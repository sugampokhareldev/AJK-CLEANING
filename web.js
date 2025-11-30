const express = require('express');
const path = require('path');
const fs = require('fs');

const router = express.Router();

// Serve main page
router.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'index.html'));
});

// Serve admin page with CSRF token injection
router.get(['/admin', '/admin/login'], (req, res) => {
    const csrfProtection = req.app.get('csrfProtection');

    csrfProtection(req, res, (err) => {
        if (err) {
            return res.status(500).send('Error generating CSRF token.');
        }

        const csrfToken = req.csrfToken();
        const adminHtmlPath = path.join(__dirname, '..', 'admin.html');

        try {
            if (!fs.existsSync(adminHtmlPath)) {
                return res.status(500).send('Admin interface file not found.');
            }
            let adminHtml = fs.readFileSync(adminHtmlPath, 'utf8');
            adminHtml = adminHtml.replace(
                '<meta name="csrf-token" content="">',
                `<meta name="csrf-token" content="${csrfToken}">\n    <script>window.CSRF_TOKEN = "${csrfToken}";</script>`
            );
            res.send(adminHtml);
        } catch (error) {
            res.status(500).send('Error loading admin page.');
        }
    });
});


// Serve other static HTML pages
router.get('/chat', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'chat.html'));
});

router.get('/impressum', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'impressum.html'));
});

router.get('/datenschutz', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'datenschutz.html'));
});

module.exports = router;
