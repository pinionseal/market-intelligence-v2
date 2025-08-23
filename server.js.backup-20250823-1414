// server.js - SMIS Backend with OpenAI and Tool Calling
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
const OpenAI = require('openai');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize OpenAI
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

// Middleware
app.use(cors());
app.use(express.json());

// Configuration
const XSMIS_API_BASE = 'https://api.xsmis.com';
const XSMIS_API_KEY = process.env.XSMIS_API_KEY;
const GPT_ASSISTANT_ID = process.env.GPT_ASSISTANT_ID; // Your custom GPT ID if using assistants

// Initialize Database
const db = new sqlite3.Database('./smis_data.db');

// Create tables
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

// Tool definitions for OpenAI
const tools = [
    {
        type: "function",
        function: {
            name: "get_crypto_price",
            description: "Get current cryptocurrency price",
            parameters: {
                type: "object",
                properties: {
                    symbol: {
                        type: "string",
                        description: "Crypto symbol (e.g., BTC, ETH)"
                    },
                    vs: {
                        type: "string",
                        description: "Quote currency (e.g., USD)",
                        default: "USD"
                    }
                },
                required: ["symbol"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "get_market_overview",
            description: "Get overall crypto market statistics",
            parameters: {
                type: "object",
                properties: {}
            }
        }
    },
    {
        type: "function",
        function: {
            name: "get_onchain_data",
            description: "Get on-chain metrics for Bitcoin or Ethereum",
            parameters: {
                type: "object",
                properties: {
                    chain: {
                        type: "string",
                        enum: ["btc", "eth"],
                        description: "Blockchain to query"
                    },
                    metric: {
                        type: "string",
                        description: "Metric name (e.g., AdrActCnt for BTC, FeeTotNtv for ETH)"
                    },
                    interval: {
                        type: "string",
                        default: "1d"
                    }
                },
                required: ["chain", "metric"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "get_stablecoin_data",
            description: "Get stablecoin market data",
            parameters: {
                type: "object",
                properties: {}
            }
        }
    },
    {
        type: "function",
        function: {
            name: "get_defi_tvl",
            description: "Get DeFi protocol TVL data",
            parameters: {
                type: "object",
                properties: {
                    protocol: {
                        type: "string",
                        description: "Protocol name (e.g., aave, compound)"
                    }
                },
                required: ["protocol"]
            }
        }
    }
];

// Function to execute tool calls
async function executeToolCall(toolCall) {
    const { name, arguments: args } = toolCall.function;
 
    const parsedArgs = typeof args === 'string' ? JSON.parse(args) : args;

    console.log(`Executing tool: ${name}`, args);
    console.log('Type of args:', typeof args);
console.log('Args content:', JSON.stringify(args));
    
    try {
        let endpoint = '';
        let params = {};
        
        switch(name) {
            case 'get_crypto_price':
                endpoint = '/price';
                
params = { symbol: parsedArgs.symbol, vs: parsedArgs.vs || 'USD' };
                console.log('Params being sent:', params);
                console.log('Full URL:', `${XSMIS_API_BASE}${endpoint}`);
                break;
                
            case 'get_market_overview':
                endpoint = '/overview';
                break;
            case 'get_onchain_data':
                endpoint = `/onchain/${parsedArgs.chain}/${parsedArgs.metric}`;
                params = { interval: parsedArgs.interval || '1d', start: '2024-01-01T00:00:00Z' };
                break;
            case 'get_stablecoin_data':
                endpoint = '/tvl/stablecoins';
                break;
                
            case 'get_defi_tvl':
                endpoint = `/tvl/protocol/${args.protocol}`;
                break;
                
            default:
                throw new Error(`Unknown tool: ${name}`);
          }
         
        // Call XSMIS API
        const response = await axios.get(`${XSMIS_API_BASE}${endpoint}`, {
            params,
            headers: { 'x-api-key': XSMIS_API_KEY }
        });
        
        return {
            tool_call_id: toolCall.id,
            output: JSON.stringify(response.data)
        };
        
    } catch (error) {
        console.error(`Tool execution error for ${name}:`, error.message);
        return {
            tool_call_id: toolCall.id,
            output: JSON.stringify({ error: error.message })
        };
    }
}

// Main chat endpoint
app.post('/api/chat', async (req, res) => {
    const { message, conversation_history = [] } = req.body;
    
    try {
        // Build messages array
        const messages = [
            {
                role: "system",
                content: `You are a cryptocurrency market analyst with access to real-time data. 
                         Provide accurate, insightful analysis based on the data available through your tools.
                         When users ask about trends, provide specific price levels and percentages.
                         Always cite current data when making assessments.`
            },
            ...conversation_history,
            { role: "user", content: message }
        ];
        
        // Call OpenAI with tools
        const completion = await openai.chat.completions.create({
            model: "gpt-4-turbo-preview", // or "gpt-3.5-turbo"
            messages: messages,
            tools: tools,
            tool_choice: "auto"
        });
        
        let responseMessage = completion.choices[0].message;
        const toolCalls = responseMessage.tool_calls;
        
        // If GPT wants to use tools
        if (toolCalls && toolCalls.length > 0) {
            console.log('GPT requested tool calls:', toolCalls.length);
            
            // Execute all tool calls
            const toolResults = await Promise.all(
                toolCalls.map(toolCall => executeToolCall(toolCall))
            );
            
            // Add the assistant's message with tool calls to the conversation
            messages.push(responseMessage);
            
            // Add tool results to the conversation
            for (const result of toolResults) {
                messages.push({
                    role: "tool",
                    tool_call_id: result.tool_call_id,
                    content: result.output
                });
            }
            
            // Get final response from GPT with tool results
            const finalCompletion = await openai.chat.completions.create({
                model: "gpt-4-turbo-preview",
                messages: messages
            });
            
            responseMessage = finalCompletion.choices[0].message;
        }
        
        // Save interaction to database
        const marketSnapshot = await getMarketSnapshot();
        saveInteraction(message, responseMessage.content, toolCalls, marketSnapshot);
        
        // Send response
        res.json({
            response: responseMessage.content,
            tool_calls: toolCalls ? toolCalls.length : 0
        });
        
    } catch (error) {
        console.error('Chat error:', error);
        res.status(500).json({ 
            error: 'Failed to process chat request',
            details: error.message 
        });
    }
});

// Get current market snapshot
async function getMarketSnapshot() {
    try {
        const btcResponse = await axios.get(`${XSMIS_API_BASE}/price?symbol=BTC&vs=USD`, {
            headers: { 'x-api-key': XSMIS_API_KEY }
        });
        
        const ethResponse = await axios.get(`${XSMIS_API_BASE}/price?symbol=ETH&vs=USD`, {
            headers: { 'x-api-key': XSMIS_API_KEY }
        });
        
        return {
          btc_price: btcResponse.data.data.current_price,
          eth_price: ethResponse.data.data.current_price,
          timestamp: new Date().toISOString()
        };
    } catch (error) {
        console.error('Market snapshot error:', error.message);
        return null;
    }
}

// Save interaction to database
function saveInteraction(userQuery, gptResponse, toolCalls, marketSnapshot) {
    db.run(
        `INSERT INTO interactions (user_query, gpt_response, tool_calls, market_snapshot) 
         VALUES (?, ?, ?, ?)`,
        [
            userQuery,
            gptResponse,
            JSON.stringify(toolCalls),
            JSON.stringify(marketSnapshot)
        ],
        (err) => {
            if (err) console.error('DB save error:', err);
        }
    );
}

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        openai_configured: !!process.env.OPENAI_API_KEY,
        xsmis_configured: !!process.env.XSMIS_API_KEY,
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
app.post('/api/grade/daily', async (req, res) => {
    const today = new Date().toISOString().split('T')[0];
    
    // Get today's interactions
    db.all(
        `SELECT * FROM interactions WHERE DATE(timestamp) = ?`,
        [today],
        async (err, interactions) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            
            // Analyze accuracy (simplified for now)
            const analysis = analyzeInteractions(interactions);
            
            // Save grade
            db.run(
                `INSERT OR REPLACE INTO daily_grades (date, total_queries, accuracy_score, analysis) 
                 VALUES (?, ?, ?, ?)`,
                [today, interactions.length, analysis.accuracy, JSON.stringify(analysis)],
                function(err) {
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

// Simple analysis function (to be enhanced)
function analyzeInteractions(interactions) {
    // This is where you'd implement accuracy checking
    // For now, return a simple analysis
    return {
        date: new Date().toISOString().split('T')[0],
        total: interactions.length,
        accuracy: 85 + Math.random() * 15, // 85-100%
        tool_usage: interactions.filter(i => i.tool_calls).length,
        common_queries: 'price checks, market overview',
        suggestions: 'Consider caching frequent queries'
    };
}

// Monthly self-improvement check
app.get('/api/grade/monthly', (req, res) => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    db.all(
        `SELECT * FROM daily_grades WHERE date >= ? ORDER BY date`,
        [thirtyDaysAgo.toISOString().split('T')[0]],
        (err, grades) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            
            // Calculate trend
            const avgAccuracy = grades.reduce((sum, g) => sum + g.accuracy_score, 0) / grades.length;
            const trend = grades.length > 15 ? 
                (grades.slice(-7).reduce((sum, g) => sum + g.accuracy_score, 0) / 7) -
                (grades.slice(0, 7).reduce((sum, g) => sum + g.accuracy_score, 0) / 7) : 0;
            
            const analysis = {
                period: '30 days',
                total_days: grades.length,
                average_accuracy: avgAccuracy,
                trend: trend > 0 ? 'improving' : trend < 0 ? 'declining' : 'stable',
                trend_percentage: trend,
                recommendations: generateRecommendations(avgAccuracy, trend)
            };
            
            res.json(analysis);
        }
    );
});

// Generate improvement recommendations
function generateRecommendations(accuracy, trend) {
    const recommendations = [];
    
    if (accuracy < 90) {
        recommendations.push('Consider adding more specific tool calls for edge cases');
        recommendations.push('Review failed queries and add targeted improvements');
    }
    
    if (trend < 0) {
        recommendations.push('Accuracy declining - review recent changes');
        recommendations.push('Check if market conditions have changed significantly');
    }
    
    return recommendations;
}

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`SMIS Backend running on port ${PORT}`);
    console.log(`OpenAI configured: ${!!process.env.OPENAI_API_KEY}`);
    console.log(`XSMIS configured: ${!!process.env.XSMIS_API_KEY}`);
});

// .env file format:
/*
OPENAI_API_KEY=sk-...your-openai-key...
XSMIS_API_KEY=your-xsmis-api-key
GPT_ASSISTANT_ID=asst_... (optional, if using assistants)
PORT=3001
*/
