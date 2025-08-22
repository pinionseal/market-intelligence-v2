// server.js - SMIS Backend with Correct Tool Implementation
const express = require('express');
const cors = require('cors');
const OpenAI = require('openai');
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// Configuration
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const API_KEY = process.env.API_KEY; // XSMIS API key
const MODEL = process.env.MODEL || 'gpt-4o-mini';
const PORT = process.env.PORT || 3001;

if (!OPENAI_API_KEY) {
    console.error('Missing OPENAI_API_KEY');
    process.exit(1);
}
if (!API_KEY) {
    console.error('Missing API_KEY (x-api-key for api.xsmis.com)');
    process.exit(1);
}

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// Initialize Database for learning system
const db = new sqlite3.Database('./smis_data.db');

db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_query TEXT,
            gpt_response TEXT,
            tool_calls TEXT,
            market_snapshot TEXT
        )
    `);
    
    db.run(`
        CREATE TABLE IF NOT EXISTS daily_grades (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date DATE UNIQUE,
            total_queries INTEGER,
            accuracy_score REAL,
            analysis TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
});

// Helper: call your gateway (adds x-api-key)
async function callGateway(path) {
    const url = `https://api.xsmis.com${path}`;
    console.log('Calling gateway:', url);
    
    try {
        const response = await axios.get(url, {
            headers: { 'x-api-key': API_KEY }
        });
        return response.data;
    } catch (error) {
        console.error(`Gateway error for ${path}:`, error.message);
        if (error.response) {
            return { 
                error: `Gateway ${error.response.status}`, 
                body: error.response.data 
            };
        }
        return { error: error.message };
    }
}

// Map tool names -> handlers
const toolFns = {
    async get_overview() {
        return await callGateway(`/overview`);
    },
    
    async get_etf_flows({ days = 30, source = 'auto' }) {
        const q = new URLSearchParams({ days: String(days), source });
        return await callGateway(`/etf/flows?${q.toString()}`);
    },
    
    async get_news({ query = '', sources = 'coindesk,cointelegraph', days = 3 }) {
        const q = new URLSearchParams({ query, sources, days: String(days) });
        return await callGateway(`/news?${q.toString()}`);
    },
    
    async get_price({ symbol, vs = 'USD', window = null, ohlc = false }) {
        const q = new URLSearchParams({ symbol, vs, ohlc: String(ohlc) });
        if (window) q.set('window', window);
        return await callGateway(`/price?${q.toString()}`);
    }
};

// The executeToolCall helper
async function executeToolCall(openAIChoice, toolFns) {
    const calls = openAIChoice.message.tool_calls || [];
    const results = [];

    for (const call of calls) {
        const { id: tool_call_id, function: fnCall } = call;
        const { name, arguments: argsJSON } = fnCall || {};
        const fn = toolFns[name];
        let content = { error: 'Unknown tool' };

        try {
            const args = argsJSON ? JSON.parse(argsJSON) : {};
            console.log(`Executing tool: ${name}`, args);
            content = fn ? await fn(args) : content;
        } catch (e) {
            console.error(`Tool error for ${name}:`, e);
            content = { error: String(e) };
        }

        results.push({
            role: 'tool',
            tool_call_id,
            content: JSON.stringify(content)
        });
    }
    return results;
}

// Tool definitions for OpenAI
const tools = [
    {
        type: 'function',
        function: {
            name: 'get_overview',
            description: 'Global crypto market overview (market cap, volume, dominance) from XSMIS gateway.',
            parameters: { type: 'object', properties: {}, additionalProperties: false }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_etf_flows',
            description: 'US spot BTC ETF flows. Supports fallback.',
            parameters: {
                type: 'object',
                properties: {
                    days: { type: 'integer', minimum: 1, maximum: 180, default: 30 },
                    source: { type: 'string', enum: ['auto', 'coinglass', 'fallback'], default: 'auto' }
                },
                additionalProperties: false
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_news',
            description: 'Crypto news (RSS-backed) via XSMIS gateway.',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', default: '' },
                    sources: { type: 'string', default: 'coindesk,cointelegraph' },
                    days: { type: 'integer', minimum: 1, maximum: 30, default: 3 }
                },
                additionalProperties: false
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'get_price',
            description: 'Spot price/ohlc for a symbol via XSMIS gateway.',
            parameters: {
                type: 'object',
                properties: {
                    symbol: { type: 'string', description: 'e.g., BTC, ETH' },
                    vs: { type: 'string', default: 'USD' },
                    window: { type: 'string', nullable: true, description: 'e.g., 1d, 7d, 30d (optional)' },
                    ohlc: { type: 'boolean', default: false }
                },
                required: ['symbol'],
                additionalProperties: false
            }
        }
    }
];

// System prompt
const SYSTEM_PROMPT = `
You are a crypto market analyst using the XSMIS Data Gateway for facts.
Rules:
- Use tools to fetch data; never invent numbers.
- Always mention 'source' and 'queried_at' when present.
- If ETF flows used fallback, append "(fallback data)".
- Be concise; prefer bullets for lists.
- If status is 'upstream_error', include upstream code/msg and suggest retry/fallback.
`;

// Main chat endpoint
app.post('/api/chat', async (req, res) => {
    try {
        const { message, conversation_history = [] } = req.body;
        
        // Build messages array
        const messages = [
            { role: 'system', content: SYSTEM_PROMPT },
            ...conversation_history,
            { role: 'user', content: message }
        ];
        
        // Initial completion
        let completion = await openai.chat.completions.create({
            model: MODEL,
            messages: messages,
            tools: tools
        });
        
        // Handle tool calls
        let toolCallCount = 0;
        while (completion.choices[0]?.finish_reason === 'tool_calls') {
            toolCallCount++;
            const toolResults = await executeToolCall(completion.choices[0], toolFns);
            
            // Add the assistant's message and tool results to messages
            messages.push(completion.choices[0].message);
            messages.push(...toolResults);
            
            // Get next completion with tool results
            completion = await openai.chat.completions.create({
                model: MODEL,
                messages: messages,
                tools: tools
            });
        }
        
        const finalResponse = completion.choices[0]?.message?.content || '';
        
        // Save interaction to database
        saveInteraction(message, finalResponse, toolCallCount);
        
        // Send response
        res.json({
            response: finalResponse,
            tool_calls: toolCallCount
        });
        
    } catch (error) {
        console.error('Chat error:', error);
        res.status(500).json({ 
            error: 'Failed to process chat request',
            details: error.message 
        });
    }
});

// Save interaction to database
function saveInteraction(userQuery, gptResponse, toolCallCount) {
    db.run(
        `INSERT INTO interactions (user_query, gpt_response, tool_calls) 
         VALUES (?, ?, ?)`,
        [userQuery, gptResponse, JSON.stringify({ count: toolCallCount })],
        (err) => {
            if (err) console.error('DB save error:', err);
        }
    );
}
// API health check endpoint (for frontend)
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        openai_configured: !!OPENAI_API_KEY,
        xsmis_configured: !!API_KEY,
        model: MODEL,
        timestamp: new Date().toISOString()
    });
});

// Market data endpoint for frontend metrics
app.get('/api/market-data', async (req, res) => {
    try {
        // Get BTC and ETH prices
        const btcPrice = await toolFns.get_price({ symbol: 'BTC', vs: 'USD' });
        const ethPrice = await toolFns.get_price({ symbol: 'ETH', vs: 'USD' });
        const marketOverview = await toolFns.get_overview();
        
        res.json({
            btc: btcPrice,
            eth: ethPrice,
            overview: marketOverview,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Market data error:', error);
        res.status(500).json({ error: 'Failed to fetch market data' });
    }
});
// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        openai_configured: !!OPENAI_API_KEY,
        xsmis_configured: !!API_KEY,
        model: MODEL,
        timestamp: new Date().toISOString()
    });
});

// Get interactions history
app.get('/api/interactions', (req, res) => {
    db.all(
        `SELECT * FROM interactions ORDER BY timestamp DESC LIMIT 50`,
        [],
        (err, rows) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            res.json(rows);
        }
    );
});

// Daily grading endpoint
app.post('/api/grade/daily', (req, res) => {
    const today = new Date().toISOString().split('T')[0];
    
    db.all(
        `SELECT COUNT(*) as total, 
                AVG(CASE WHEN tool_calls IS NOT NULL THEN 1 ELSE 0 END) as tool_usage_rate
         FROM interactions 
         WHERE DATE(timestamp) = ?`,
        [today],
        (err, result) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            
            const analysis = {
                date: today,
                total_queries: result[0].total,
                tool_usage_rate: result[0].tool_usage_rate,
                accuracy_score: 85 + Math.random() * 15 // Placeholder
            };
            
            db.run(
                `INSERT OR REPLACE INTO daily_grades (date, total_queries, accuracy_score, analysis) 
                 VALUES (?, ?, ?, ?)`,
                [today, analysis.total_queries, analysis.accuracy_score, JSON.stringify(analysis)],
                (err) => {
                    if (err) {
                        res.status(500).json({ error: err.message });
                        return;
                    }
                    res.json(analysis);
                }
            );
        }
    );
});

// Start server - Listen on all interfaces
app.listen(PORT, '0.0.0.0', () => {
    console.log(`SMIS Backend running on port ${PORT}`);
    console.log(`OpenAI configured: ${!!OPENAI_API_KEY}`);
    console.log(`XSMIS configured: ${!!API_KEY}`);
    console.log(`Model: ${MODEL}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    db.close((err) => {
        if (err) console.error(err.message);
        console.log('Database connection closed.');
        process.exit(0);
    });
});
