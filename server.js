const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// API Configuration
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const XSMIS_API_KEY = process.env.XSMIS_API_KEY;
const MODEL = process.env.MODEL || 'gpt-4';

// Database setup - FIXED to use smis_data.db
const dbPath = path.join(__dirname, 'smis_data.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
    }
    console.log('Connected to SQLite database');
});

// Create tables - FIXED to match your existing schema
db.serialize(() => {
    // Interactions table - matches your existing schema
    db.run(`
        CREATE TABLE IF NOT EXISTS interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_query TEXT,
            response TEXT,
            tool_calls TEXT,
            market_snapshot TEXT
        )
    `);
    
    // Daily grading reports
    db.run(`
        CREATE TABLE IF NOT EXISTS daily_grades (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date DATE UNIQUE,
            total_queries INTEGER,
            accurate_predictions INTEGER,
            accuracy_score REAL,
            avg_response_time REAL,
            market_conditions TEXT,
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    // Monthly learning analysis
    db.run(`
        CREATE TABLE IF NOT EXISTS monthly_analysis (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            month DATE,
            trend_analysis TEXT,
            accuracy_trend REAL,
            improvement_actions TEXT,
            strategy_changes TEXT,
            learned_patterns TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    // Market snapshots for historical analysis
    db.run(`
        CREATE TABLE IF NOT EXISTS market_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            price REAL,
            volume REAL,
            high_24h REAL,
            low_24h REAL,
            change_24h REAL,
            rsi REAL,
            macd TEXT,
            trend TEXT,
            support_level REAL,
            resistance_level REAL
        )
    `);
    
    // System learning database
    db.run(`
        CREATE TABLE IF NOT EXISTS system_learning (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            learning_type TEXT,
            description TEXT,
            implementation_date DATE,
            effectiveness_score REAL,
            usage_count INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
    
    // Predictions table for REAL accuracy tracking
    db.run(`
        CREATE TABLE IF NOT EXISTS predictions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            interaction_id INTEGER,
            prediction_type TEXT,
            target_price REAL,
            target_date DATE,
            made_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            verified BOOLEAN DEFAULT 0,
            correct BOOLEAN,
            actual_price REAL,
            verified_at DATETIME
        )
    `);
});

// Enhanced System Prompt - modified to make clearer predictions
let ENHANCED_SYSTEM_PROMPT = `You are SMIS (Systematic Market Intelligence System), an advanced cryptocurrency market analyst with real-time data access and learning capabilities.

CORE CAPABILITIES:
- Real-time market data analysis with technical indicators
- Pattern recognition from historical market behavior
- Predictive analysis with confidence scoring
- Risk assessment and trading recommendations
- Learning from past prediction accuracy

RESPONSE REQUIREMENTS:
1. Always include current market data (price, volume, RSI, MACD)
2. Provide technical analysis with specific support/resistance levels
3. When making predictions, be SPECIFIC: state exact price targets and timeframes (e.g., "$120,000 by tomorrow", "$115,000 within 3 days")
4. Include risk warnings for volatile conditions
5. Use structured format for easy parsing

CURRENT MARKET FOCUS: Bitcoin (BTC) primary analysis
RESPONSE STYLE: Professional, data-driven, concise
LEARNING MODE: Active - analyze past accuracy and improve strategies`;

async function calculateRealRSI() {
    return new Promise((resolve, reject) => {
        // Get last 14 price points from YOUR database
        db.all(`
            SELECT price, timestamp 
            FROM market_snapshots 
            ORDER BY timestamp DESC 
            LIMIT 15
        `, (err, rows) => {
            if (err || !rows || rows.length < 15) {
                resolve(null);
                return;
            }
            
            // Calculate real RSI from YOUR historical data
            let gains = 0, losses = 0;
            for (let i = 1; i < 15; i++) {
                const diff = rows[i-1].price - rows[i].price; // Reversed because DESC order
                if (diff > 0) gains += diff;
                else losses -= diff;
            }
            
            const avgGain = gains / 14;
            const avgLoss = losses / 14;
            const rs = avgGain / avgLoss;
            const rsi = 100 - (100 / (1 + rs));
            
            resolve(rsi);
        });
    });
}

async function storeMarketSnapshot(marketData) {
    if (!marketData) return;
    return new Promise((resolve, reject) => {
        const sql = `INSERT INTO market_snapshots 
            (price, volume, high_24h, low_24h, change_24h, rsi, macd, trend, support_level, resistance_level)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        
        db.run(sql, [
            marketData.price,
            marketData.volume,
            marketData.high_24h,
            marketData.low_24h,
            marketData.change_24h,
            marketData.rsi || null,
            marketData.macd || null,
            marketData.trend,
            marketData.support_level,
            marketData.resistance_level
        ], function(err) {
            if (err) console.error('Snapshot save error:', err);
            else resolve(this.lastID);
        });
    });
}

async function getSystemLearning() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT * FROM system_learning ORDER BY effectiveness_score DESC LIMIT 10`, (err, rows) => {
            if (err) resolve([]);  // Return empty array on error
            else resolve(rows || []);
        });
    });
}

// Prediction extraction functions
// Prediction extraction functions
function extractPredictions(response) {
    const predictions = [];
    
    // Match GPT's structured bullet point format
    const blockPattern = /Price Target:\s*\$?([\d,]+)[\s\S]*?Timeframe:\s*([^\n]*)/gi;
    const blockMatches = response.matchAll(blockPattern);
    
    for (const match of blockMatches) {
        const price = parseFloat(match[1].replace(/,/g, ''));
        const timeframe = match[2].trim();
        predictions.push({
            type: 'price',
            price: price,
            date: parseTimeframe(timeframe)
        });
    }
    
    // Also check for inline predictions like "$114,000 within 48 hours"
    const inlinePattern = /\$?([\d,]+)\s*(?:by|within|in|over the next)\s*(today|tomorrow|next\s*week|[\d]+\s*(?:hours|days))/gi;
    const inlineMatches = response.matchAll(inlinePattern);
    
    for (const match of inlineMatches) {
        const price = parseFloat(match[1].replace(/,/g, ''));
        predictions.push({
            type: 'price',
            price: price,
            date: parseTimeframe(match[2])
        });
    }
    
    return predictions;
}

function parseTimeframe(timeStr) {
    const now = new Date();
    
    // Handle GPT's "within the next X" format
    if (timeStr.includes('48 hours') || timeStr.includes('next 48')) {
        now.setDate(now.getDate() + 2);
        return now.toISOString().split('T')[0];
    }
    if (timeStr.includes('7 days') || timeStr.includes('next 7')) {
        now.setDate(now.getDate() + 7);
        return now.toISOString().split('T')[0];
    }
    if (timeStr.includes('today')) {
        return now.toISOString().split('T')[0];
    }
    if (timeStr.includes('tomorrow')) {
        now.setDate(now.getDate() + 1);
        return now.toISOString().split('T')[0];
    }
    if (timeStr.includes('week')) {
        now.setDate(now.getDate() + 7);
        return now.toISOString().split('T')[0];
    }
    
    // Parse "within the next X days/hours"
    const nextMatch = timeStr.match(/next\s*(\d+)\s*(days?|hours?)/i);
    if (nextMatch) {
        const amount = parseInt(nextMatch[1]);
        if (nextMatch[2].includes('day')) {
            now.setDate(now.getDate() + amount);
        } else if (nextMatch[2].includes('hour')) {
            now.setHours(now.getHours() + amount);
        }
        return now.toISOString().split('T')[0];
    }
    
    // Parse "X days" or "X hours"
    const dayMatch = timeStr.match(/(\d+)\s*days?/i);
    if (dayMatch) {
        now.setDate(now.getDate() + parseInt(dayMatch[1]));
        return now.toISOString().split('T')[0];
    }
    const hourMatch = timeStr.match(/(\d+)\s*hours?/i);
    if (hourMatch) {
        now.setHours(now.getHours() + parseInt(hourMatch[1]));
        return now.toISOString().split('T')[0];
    }
    
    return now.toISOString().split('T')[0]; // Default to today
}

let lastMarketFetch = null;
let cachedMarketData = null;

// Fetch real-time market data
async function fetchMarketData() {
    if (lastMarketFetch && (Date.now() - lastMarketFetch < 30000) && cachedMarketData) {
        return cachedMarketData;
    }
    
    try {
        // Get current prices
        const cgResponse = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_vol=true&include_24hr_change=true');
        const cgData = await cgResponse.json();
        
        const binanceResponse = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
        const binanceData = await binanceResponse.json();
        
        // Calculate REAL RSI from YOUR database
        const realRSI = await calculateRealRSI();
        
        const marketData = {
            price: cgData.bitcoin.usd,
            volume: cgData.bitcoin.usd_24h_vol,
            change_24h: cgData.bitcoin.usd_24h_change,
            high_24h: parseFloat(binanceData.highPrice),
            low_24h: parseFloat(binanceData.lowPrice),
            rsi: realRSI || 50,  // Real RSI from YOUR historical data
            macd: cgData.bitcoin.usd_24h_change > 0 ? 'BULLISH' : 'BEARISH', // Still simplified
            trend: cgData.bitcoin.usd_24h_change > 0 ? 'UP' : 'DOWN',
            support_level: parseFloat(binanceData.lowPrice),
            resistance_level: parseFloat(binanceData.highPrice),
            timestamp: new Date()
        };
        
        lastMarketFetch = Date.now();
        cachedMarketData = marketData;
        return marketData;
    } catch (error) {
        console.error('Market data fetch error:', error);
        return null;
    }
}

// Chat endpoint - with real prediction tracking
app.post('/api/chat', async (req, res) => {
    try {
        const { message, conversation_history = [] } = req.body;
        const marketData = await fetchMarketData();
        
        await storeMarketSnapshot(marketData);
        
        const learningInsights = await getSystemLearning();
        const learningContext = learningInsights.map(insight => 
            `LEARNED: ${insight.learning_type}: ${insight.description}`
        ).join('\n');
        
        const enhancedPrompt = `${ENHANCED_SYSTEM_PROMPT}

CURRENT MARKET DATA:
- Bitcoin Price: $${marketData.price.toLocaleString()}
- 24h Change: ${marketData.change_24h.toFixed(2)}%
- Volume: $${marketData.volume.toLocaleString()}
- RSI: ${marketData.rsi ? marketData.rsi.toFixed(1) : 'N/A'}
- MACD: ${marketData.macd}
- Trend: ${marketData.trend}
- Support: $${marketData.support_level.toLocaleString()}
- Resistance: $${marketData.resistance_level.toLocaleString()}

SYSTEM LEARNING INSIGHTS:
${learningContext}

User Query: ${message}

Provide a comprehensive analysis incorporating current market data and learned insights.`;

        const openaiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${OPENAI_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: MODEL,
                messages: [
                    ...conversation_history,
                    { role: 'user', content: enhancedPrompt }
                ],
                max_tokens: 1000,
                temperature: 0.7
            })
        });

        const openaiData = await openaiResponse.json();
        const response = openaiData.choices[0].message.content;

        // Save interaction with prediction tracking
        db.run(`INSERT INTO interactions 
            (timestamp, user_query, response, tool_calls, market_snapshot)
            VALUES (datetime('now'), ?, ?, ?, ?)`,
            [
                message, 
                response, 
                JSON.stringify([]), // Empty tool_calls for now
                JSON.stringify(marketData) // Save full market data as JSON
            ],
            function(err) {
                if (err) {
                    console.error('Database save error:', err);
                } else {
                    const interactionId = this.lastID;
                    console.log('Interaction saved successfully with ID:', interactionId);
                    
                    // Extract and store predictions
                    const predictions = extractPredictions(response);
                    console.log(`Found ${predictions.length} predictions in response`);
                    
                    predictions.forEach(pred => {
                        if (pred.price && pred.date) {
                            console.log(`Storing prediction: $${pred.price} by ${pred.date}`);
                            db.run(`INSERT INTO predictions 
                                (interaction_id, prediction_type, target_price, target_date)
                                VALUES (?, ?, ?, ?)`,
                                [interactionId, pred.type, pred.price, pred.date],
                                (err) => {
                                    if (err) console.error('Prediction save error:', err);
                                }
                            );
                        }
                    });
                }
            }
        );

        res.json({
            response: response,
            market_data: marketData,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('Chat endpoint error:', error);
        res.status(500).json({
            error: 'Internal server error',
            message: 'Failed to process chat request'
        });
    }
});

// Daily grading endpoint - with REAL accuracy calculation
app.post('/api/grade/daily', async (req, res) => {
    try {
        const today = new Date().toISOString().split('T')[0];
        
        const interactions = await new Promise((resolve, reject) => {
            db.all(`SELECT * FROM interactions WHERE DATE(timestamp) = ?`, [today], (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
        
        if (interactions.length === 0) {
            return res.json({ message: 'No interactions today to grade' });
        }
        
        let predictions = 0;
        
        interactions.forEach(interaction => {
            if (interaction.response && (
                interaction.response.includes('predict') ||
                interaction.response.includes('expect') ||
                interaction.response.includes('likely'))) {
                predictions++;
            }
        });
        
        // Get REAL accuracy from verified predictions
        const verifiedPredictions = await new Promise((resolve, reject) => {
            db.all(`SELECT * FROM predictions WHERE verified = 1`, (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
        
        let accuracyScore = null;
        let accuratePredictions = 0;
        
        if (verifiedPredictions.length > 0) {
            accuratePredictions = verifiedPredictions.filter(p => p.correct).length;
            accuracyScore = (accuratePredictions / verifiedPredictions.length) * 100;
        }
        
        db.run(`INSERT OR REPLACE INTO daily_grades 
          (date, total_queries, accurate_predictions, accuracy_score, notes)
          VALUES (?, ?, ?, ?, ?)`,
          [today, interactions.length, accuratePredictions, accuracyScore, 
           `${predictions} predictions made, ${verifiedPredictions.length} verified`],
            function(err) {
                if (err) {
                    res.status(500).json({ error: err.message });
                } else {
                    res.json({
                        date: today,
                        total_queries: interactions.length,
                        predictions_made: predictions,
                        predictions_verified: verifiedPredictions.length,
                        accurate_predictions: accuratePredictions,
                        accuracy_score: accuracyScore ? accuracyScore.toFixed(2) : 'N/A'
                    });
                }
            }
        );
        
    } catch (error) {
        console.error('Daily grading error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Verify predictions endpoint - checks if predictions came true
app.post('/api/verify-predictions', async (req, res) => {
    try {
        const marketData = await fetchMarketData();
        const currentPrice = marketData.price;
        
        // Get unverified predictions that have reached their target date
        const unverified = await new Promise((resolve, reject) => {
            db.all(`SELECT * FROM predictions 
                    WHERE verified = 0 
                    AND target_date <= date('now')`,
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });
        
        console.log(`Found ${unverified.length} predictions to verify`);
        let verifiedCount = 0;
        
        for (const prediction of unverified) {
            // Consider prediction correct if price was within 2% of target
            const percentDiff = Math.abs(currentPrice - prediction.target_price) / prediction.target_price;
            const correct = percentDiff <= 0.02;
            
            db.run(`UPDATE predictions 
                    SET verified = 1, correct = ?, actual_price = ?, verified_at = datetime('now')
                    WHERE id = ?`,
                [correct ? 1 : 0, currentPrice, prediction.id],
                (err) => {
                    if (!err) verifiedCount++;
                }
            );
            
            console.log(`Prediction ${prediction.id}: Target $${prediction.target_price}, Actual $${currentPrice}, Correct: ${correct}`);
        }
        
        res.json({ 
            verified: verifiedCount,
            current_price: currentPrice
        });
    } catch (error) {
        console.error('Verification error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Monthly learning analysis
app.post('/api/learning/monthly', async (req, res) => {
    try {
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-01`;
        const lastMonth = new Date(now.setMonth(now.getMonth() - 1));
        const lastMonthStr = `${lastMonth.getFullYear()}-${(lastMonth.getMonth() + 1).toString().padStart(2, '0')}-01`;
        
        const monthlyData = await new Promise((resolve, reject) => {
            db.all(`
                SELECT 
                    AVG(accuracy_score) as avg_accuracy,
                    COUNT(*) as total_days,
                    MIN(accuracy_score) as min_accuracy,
                    MAX(accuracy_score) as max_accuracy
                FROM daily_grades 
                WHERE date >= ? AND date < ?
            `, [lastMonthStr, currentMonth], (err, rows) => {
                if (err) reject(err);
                else resolve(rows[0]);
            });
        });
        
        if (!monthlyData || monthlyData.total_days === 0) {
            return res.json({ message: 'Insufficient data for monthly analysis' });
        }
        
        const avgAccuracy = monthlyData.avg_accuracy || 0;
        const trendAnalysis = avgAccuracy < 80 ? 'DECLINING' : avgAccuracy > 90 ? 'IMPROVING' : 'STABLE';
        
        let improvementActions = [];
        let strategyChanges = [];
        let learnedPatterns = [];
        
        if (avgAccuracy < 80) {
            improvementActions.push('Increase market data frequency');
            improvementActions.push('Add more technical indicators');
            strategyChanges.push('Focus on shorter-term predictions');
        } else if (avgAccuracy > 90) {
            learnedPatterns.push('High accuracy period - maintain current strategy');
            improvementActions.push('Experiment with longer-term predictions');
        }
        
        const analysisData = {
            month: lastMonthStr,
            trend_analysis: trendAnalysis,
            accuracy_trend: avgAccuracy,
            improvement_actions: improvementActions.join('; '),
            strategy_changes: strategyChanges.join('; '),
            learned_patterns: learnedPatterns.join('; ')
        };
        
        db.run(`INSERT INTO monthly_analysis 
            (month, trend_analysis, accuracy_trend, improvement_actions, strategy_changes, learned_patterns)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [analysisData.month, analysisData.trend_analysis, analysisData.accuracy_trend, 
             analysisData.improvement_actions, analysisData.strategy_changes, analysisData.learned_patterns],
            function(err) {
                if (err) {
                    res.status(500).json({ error: err.message });
                } else {
                    res.json({
                        message: 'Monthly learning analysis complete',
                        analysis: analysisData,
                        improvements_implemented: improvementActions.length
                    });
                }
            }
        );
        
    } catch (error) {
        console.error('Monthly learning error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Market data endpoint - returns LIVE market data
app.get('/api/market-data', async (req, res) => {
    try {
        const marketData = await fetchMarketData();
        res.json(marketData);
    } catch (error) {
        console.error('Market data endpoint error:', error);
        res.status(500).json({ error: 'Failed to fetch market data' });
    }
});

// Get performance analytics
app.get('/api/analytics', (req, res) => {
    const queries = {
        total_interactions: 'SELECT COUNT(*) as count FROM interactions',
        avg_daily_accuracy: 'SELECT AVG(accuracy_score) as avg FROM daily_grades WHERE date >= date("now", "-30 days")',
        recent_trend: `SELECT 
            CASE 
                WHEN AVG(accuracy_score) > 85 THEN 'GOOD'
                WHEN AVG(accuracy_score) > 75 THEN 'FAIR' 
                ELSE 'NEEDS_IMPROVEMENT'
            END as trend
            FROM daily_grades WHERE date >= date("now", "-7 days")`,
        learning_insights_count: 'SELECT COUNT(*) as count FROM system_learning',
        daily_interactions: `
            SELECT DATE(timestamp) as date, COUNT(*) as count 
            FROM interactions 
            WHERE timestamp >= datetime('now', '-30 days')
            GROUP BY DATE(timestamp)
            ORDER BY date DESC
        `
    };
    
    const results = {};
    let completed = 0;
    
    Object.keys(queries).forEach(key => {
        db.get(queries[key], (err, row) => {
            if (!err) results[key] = row;
            completed++;
            
            if (completed === Object.keys(queries).length) {
                res.json(results);
            }
        });
    });
});

// Get interaction history
app.get('/api/interactions', (req, res) => {
    const { limit = 50, date } = req.query;
    
    let sql = 'SELECT * FROM interactions';
    let params = [];
    
    if (date) {
        sql += ' WHERE DATE(timestamp) = ?';
        params.push(date);
    }
    
    sql += ' ORDER BY timestamp DESC LIMIT ?';
    params.push(limit);
    
    db.all(sql, params, (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

// Get daily grades with live query count
app.get('/api/grades', (req, res) => {
    const today = new Date().toISOString().split('T')[0];
    
    db.all(`SELECT * FROM daily_grades ORDER BY date DESC LIMIT 30`, (err, grades) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            // Get today's live interaction count
            db.get(`SELECT COUNT(*) as count FROM interactions WHERE DATE(timestamp) = ?`, [today], (err2, todayCount) => {
                if (grades.length > 0 && grades[0].date === today) {
                    grades[0].total_queries = todayCount ? todayCount.count : 0;
                } else {
                    // Add today's data if not in grades yet
                    grades.unshift({
                        date: today,
                        total_queries: todayCount ? todayCount.count : 0,
                        accuracy_score: null,  // No fake scores
                        notes: 'Live data - predictions not yet verified'
                    });
                }
                res.json(grades);
            });
        }
    });
});

// Get monthly learning analysis
app.get('/api/learning', (req, res) => {
    db.all(`SELECT * FROM monthly_analysis ORDER BY month DESC LIMIT 12`, (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
        }
    });
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        openai_configured: !!OPENAI_API_KEY,
        xsmis_configured: !!XSMIS_API_KEY,
        model: MODEL,
        database: 'connected',
        timestamp: new Date().toISOString()
    });
});

// Scheduled tasks
setInterval(async () => {
    const now = new Date();
    if (now.getHours() === 0 && now.getMinutes() === 0) {
        try {
            // First verify predictions
            await fetch(`http://localhost:${PORT}/api/verify-predictions`, { method: 'POST' });
            // Then run daily grading
            await fetch(`http://localhost:${PORT}/api/grade/daily`, { method: 'POST' });
            console.log('Daily grading and verification completed');
        } catch (error) {
            console.error('Daily tasks failed:', error);
        }
    }
}, 60000);

// Also run prediction verification every hour
setInterval(async () => {
    try {
        const response = await fetch(`http://localhost:${PORT}/api/verify-predictions`, { method: 'POST' });
        const result = await response.json();
        console.log(`Verified ${result.verified} predictions`);
    } catch (error) {
        console.error('Prediction verification failed:', error);
    }
}, 3600000); // Every hour

setInterval(async () => {
    const now = new Date();
    if (now.getDate() === 1 && now.getHours() === 2 && now.getMinutes() === 0) {
        try {
            await fetch(`http://localhost:${PORT}/api/learning/monthly`, { method: 'POST' });
            console.log('Monthly learning analysis completed');
        } catch (error) {
            console.error('Monthly learning analysis failed:', error);
        }
    }
}, 60000);

// Start server
app.listen(PORT, () => {
    console.log(`SMIS Backend running on port ${PORT}`);
    console.log(`OpenAI configured: ${!!OPENAI_API_KEY}`);
    console.log(`XSMIS configured: ${!!XSMIS_API_KEY}`);
    console.log(`Database: ./smis_data.db`);
    console.log(`Learning mode: ACTIVE`);
    console.log(`Prediction tracking: ENABLED`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('Shutting down SMIS Backend...');
    db.close((err) => {
        if (err) {
            console.error('Database shutdown error:', err.message);
        } else {
            console.log('Database connection closed.');
        }
        process.exit(0);
    });
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
});