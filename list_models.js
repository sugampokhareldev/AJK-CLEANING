require('dotenv').config();
const fs = require('fs');

const geminiApiKey = process.env.GEMINI_API_KEY;

if (!geminiApiKey) {
    console.error('❌ GEMINI_API_KEY is missing in .env file');
    process.exit(1);
}

async function listModels() {
    try {
        const { default: fetch } = await import('node-fetch');
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${geminiApiKey}`;

        console.log('🔍 Fetching available Gemini models...');

        const response = await fetch(url);
        const data = await response.json();

        if (!response.ok) {
            console.error('❌ API Error:', data);
            return;
        }

        if (data.models) {
            console.log('✅ Available Models found. Writing to models.json...');
            fs.writeFileSync('models.json', JSON.stringify(data.models, null, 2));
            console.log('✅ Successfully wrote models to models.json');

            // Print a summary to console as well
            console.log('--- Model Summary ---');
            data.models.forEach(model => {
                if (model.name.includes('gemini')) {
                    console.log(`- ${model.name}`);
                }
            });
            console.log('---------------------');
        } else {
            console.log('⚠️ No models found in response:', data);
        }
    } catch (error) {
        console.error('❌ Network Error:', error.message);
    }
}

listModels();
