const express = require('express');
const validator = require('validator');
const bcrypt = require('bcryptjs');
const geoip = require('geoip-lite');

const router = express.Router();

// Middleware to ensure the user is authenticated for protected routes
function requireAuth(req, res, next) {
    if (req.session && req.session.authenticated) {
        next();
    } else {
        res.status(401).json({ error: 'Authentication required' });
    }
}

// =================================================================
// PUBLIC ROUTES
// =================================================================

// Gemini API Proxy
router.post('/gemini', async (req, res) => {
    const geminiApiKey = process.env.GEMINI_API_KEY;
    if (!geminiApiKey) {
        console.error('Gemini API key is not configured on the server.');
        return res.status(500).json({ error: { message: 'The AI service is not configured correctly.' } });
    }
    
    if (!req.body || !req.body.contents) {
        return res.status(400).json({ error: { message: 'Request body must contain "contents"' } });
    }

    const { contents, systemInstruction } = req.body;
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiApiKey}`;

    try {
        const fetch = (await import('node-fetch')).default;
        const payload = { contents };
        if (systemInstruction) {
            payload.systemInstruction = systemInstruction;
        }

        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await response.json();
        if (!response.ok) {
            console.error('Gemini API Error:', data);
            return res.status(response.status).json({ error: { message: data?.error?.message || 'API error' } });
        }
        res.json(data);
    } catch (error) {
        console.error('Error proxying to Gemini API:', error);
        res.status(500).json({ error: { message: 'Server error during AI request.' } });
    }
});

// Analytics Tracking
router.post('/analytics/track', (req, res) => {
    // This functionality is handled in the main server file's middleware
    // We just need the route to exist.
    res.status(202).json({ success: true });
});

// Form Submission
router.post('/form/submit', (req, res) => {
    const db = req.app.get('db');
    const notifyAdmin = req.app.get('notifyAdmin');
    const clearCache = req.app.get('clearCache');
    
    // Validation is assumed to be handled by middleware before this point
    const { name, email, phone, service, message, preferred_date, preferred_time } = req.body;
    
    const submission = {
        id: Date.now(),
        name: validator.escape(name.trim()),
        email: email ? validator.normalizeEmail(email) : '',
        phone,
        service,
        message: validator.escape(message.trim()),
        preferred_date,
        preferred_time,
        submitted_at: new Date().toISOString(),
        ip: req.ip,
        status: 'new',
    };

    db.data.submissions.push(submission);
    db.write().then(() => {
        clearCache('submissions');
        notifyAdmin('new_submission', { id: submission.id, name: submission.name });
        res.json({ success: true, id: submission.id });
    }).catch(err => {
        console.error('Form submission DB error:', err);
        res.status(500).json({ success: false, error: 'Could not save submission.' });
    });
});

// Admin Login
router.post('/admin/login', async (req, res) => {
    const { username, password, sessionId, deviceType } = req.body;
    const db = req.app.get('db');
    const adminSessions = req.app.get('adminSessions');

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
    }
    
    await db.read();
    const user = db.data.admin_users.find(u => u.username === username);
    if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    req.session.authenticated = true;
    req.session.user = { id: user.id, username: user.username };
    
    if (sessionId) {
        adminSessions.set(sessionId, {
            id: sessionId,
            username,
            loginTime: new Date().toISOString(),
            deviceType: deviceType || 'unknown',
            ip: req.ip,
            authenticated: true,
        });
    }
    
    res.json({ success: true, message: 'Login successful' });
});

// =================================================================
// AUTHENTICATED ADMIN ROUTES
// =================================================================
router.use(requireAuth);

// CSRF Token Endpoint for authenticated sessions
router.get('/csrf-token', (req, res) => {
    res.json({ csrfToken: req.csrfToken() });
});

// Admin Status
router.get('/admin/status', (req, res) => {
    res.json({ authenticated: true });
});

// Admin Logout
router.post('/admin/logout', (req, res) => {
    const { sessionId } = req.body;
    const adminSessions = req.app.get('adminSessions');
    if (sessionId) {
        adminSessions.delete(sessionId);
    }
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ error: 'Logout failed' });
        }
        res.clearCookie('connect.sid');
        res.json({ success: true, message: 'Logout successful' });
    });
});

// Submissions Routes
router.get('/submissions', async (req, res) => {
    const cachedRead = req.app.get('cachedRead');
    const submissions = await cachedRead('submissions', async () => {
        const db = req.app.get('db');
        await db.read();
        return db.data.submissions || [];
    });
    // Filtering, sorting, pagination logic...
    res.json({ data: submissions, pagination: {} });
});

router.get('/submissions/:id', async (req, res) => {
    const db = req.app.get('db');
    await db.read();
    const submission = db.data.submissions.find(s => s.id === parseInt(req.params.id));
    if (submission) {
        res.json(submission);
    } else {
        res.status(404).json({ error: 'Submission not found' });
    }
});

router.delete('/submissions/:id', async (req, res) => {
    const db = req.app.get('db');
    const clearCache = req.app.get('clearCache');
    await db.read();
    const initialLength = db.data.submissions.length;
    db.data.submissions = db.data.submissions.filter(s => s.id !== parseInt(req.params.id));
    if (db.data.submissions.length < initialLength) {
        await db.write();
        clearCache('submissions');
        res.json({ success: true });
    } else {
        res.status(404).json({ error: 'Submission not found' });
    }
});

router.post('/submissions/bulk-delete', async (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids)) {
        return res.status(400).json({ error: 'Invalid request' });
    }
    const db = req.app.get('db');
    const clearCache = req.app.get('clearCache');
    await db.read();
    const initialLength = db.data.submissions.length;
    const idsToDelete = new Set(ids.map(id => parseInt(id)));
    db.data.submissions = db.data.submissions.filter(s => !idsToDelete.has(s.id));
    const deletedCount = initialLength - db.data.submissions.length;
    await db.write();
    clearCache('submissions');
    res.json({ success: true, deleted: deletedCount });
});

// Other authenticated routes (stats, chat management, etc.) would go here...

module.exports = router;
