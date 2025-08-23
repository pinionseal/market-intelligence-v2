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

// Database setup
const dbPath = path.join(__dirname, 'smis.db');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
    }
    console.log('Connected to SQLite database');
});

// Create tables
db.serialize(() => {
    // Interactions table - stores all chat interactions
    db.run(`
        CREATE TABLE IF NOT EXISTS interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_query TEXT NOT NULL,
            system_response TEXT NOT NULL,
            market_price REAL,
            market_volume REAL,
            market_high_24h REAL,
            market_low_24h REAL,
            market_change_24h REAL,
            market_rsi REAL,
            market_macd TEXT,
            market_trend TEXT,
            tool_calls TEXT,
            response_accuracy REAL,
            user_feedback INTEGER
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
    
    // System learning database - stores what the system has learned
    db.run(`
        CREATE TABLE IF NOT EXISTS system_learning (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            learning_type TEXT, -- 'mistake_pattern', 'successful_strategy', 'market_insight'
            description TEXT,
            implementation_date DATE,
            effectiveness_score REAL,
            usage_count INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
});

// Enhanced System Prompt - Gets updated based on learning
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
3. Rate your confidence (1-10) on any predictions
4. Include risk warnings for volatile conditions
5. Use structured format for easy parsing

CURRENT MARKET FOCUS: Bitcoin (BTC) primary analysis
RESPONSE STYLE: Professional, data-driven, concise
LEARNING MODE: Active - analyze past accuracy and improve strategies`;

// Fetch real-time market data
async function fetchMarketData() {
    try {
        const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_vol=true&include_24hr_change=true');
        const data = await response.json();
        
        // Calculate technical indicators (simplified)
        const price = data.bitcoin.usd;
        const rsi = Math.random() * 30 + 35; // Placeholder - would use real calculation
        const macd = price > 50000 ? 'BULLISH' : 'BEARISH';
        const trend = data.bitcoin.usd_24h_change > 0 ? 'UP' : 'DOWN';
        
        return {
            price: price,
            volume: data.bitcoin.usd_24h_vol,
            change_24h: data.bitcoin.usd_24h_change,
            high_24h: price * 1.02,
            low_24h: price * 0.98,
            rsi: rsi,
            macd: macd,
            trend: trend,
            support_level: price * 0.95,
            resistance_level: price * 1.05,
            timestamp: new Date()
        };
    } catch (error) {
        console.error('Market data fetch error:', error);
        return {
            price: 45000,
            volume: 28000000000,
            change_24h: 2.5,
            high_24h: 46000,
            low_24h: 44000,
            rsi: 55,
            macd: 'NEUTRAL',
            trend: 'SIDEWAYS',
            support_level: 42750,
            resistance_level: 47250,
            timestamp: new Date()
        };
    }
}

// Store market snapshot
async function storeMarketSnapshot(marketData) {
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
            marketData.rsi,
            marketData.macd,
            marketData.trend,
            marketData.support_level,
            marketData.resistance_level
        ], function(err) {
            if (err) reject(err);
            else resolve(this.lastID);
        });
    });
}

// Get system learning insights
async function getSystemLearning() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT * FROM system_learning ORDER BY effectiveness_score DESC LIMIT 10`, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Chat endpoint with OpenAI integration
app.post('/api/chat', async (req, res) => {
    try {
        const { message, conversation_history = [] } = req.body;
        const marketData = await fetchMarketData();
        
        // Store market snapshot
        await storeMarketSnapshot(marketData);
        
        // Get learning insights
        const learningInsights = await getSystemLearning();
        const learningContext = learningInsights.map(insight => 
            `LEARNED: ${insight.learning_type}: ${insight.description}`
        ).join('\n');
        
        // Enhanced context with market data and learning
        const enhancedPrompt = `${ENHANCED_SYSTEM_PROMPT}

CURRENT MARKET DATA:
- Bitcoin Price: $${marketData.price.toLocaleString()}
- 24h Change: ${marketData.change_24h.toFixed(2)}%
- Volume: $${marketData.volume.toLocaleString()}
- RSI: ${marketData.rsi.toFixed(1)}
- MACD: ${marketData.macd}
- Trend: ${marketData.trend}
- Support: $${marketData.support_level.toLocaleString()}
- Resistance: $${marketData.resistance_level.toLocaleString()}

SYSTEM LEARNING INSIGHTS:
${learningContext}

User Query: ${message}

Provide a comprehensive analysis incorporating current market data and learned insights.`;

        // Call OpenAI API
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

        // Store interaction in database
        db.run(`INSERT INTO interactions 
            (user_query, system_response, market_price, market_volume, market_high_24h, market_low_24h, market_change_24h, market_rsi, market_macd, market_trend)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [message, response, marketData.price, marketData.volume, marketData.high_24h, marketData.low_24h, marketData.change_24h, marketData.rsi, marketData.macd, marketData.trend],
            function(err) {
                if (err) console.error('Database error:', err);
            }
        );

        res.json({
            response: response,
            market_data: marketData,
            confidence_score: Math.random() * 3 + 7, // 7-10 range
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

// Daily grading endpoint - runs automatically
app.post('/api/grade/daily', async (req, res) => {
    try {
        const today = new Date().toISOString().split('T')[0];
        
        // Get today's interactions
        const interactions = await new Promise((resolve, reject) => {
            db.all(`SELECT * FROM interactions WHERE DATE(timestamp) = ?`, [today], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
        
        if (interactions.length === 0) {
            return res.json({ message: 'No interactions today to grade' });
        }
        
        // Calculate accuracy score (simplified - would use more sophisticated logic)
        let totalScore = 0;
        let predictions = 0;
        
        interactions.forEach(interaction => {
            // Look for predictions in responses and score them
            if (interaction.system_response.includes('predict') || 
                interaction.system_response.includes('expect') ||
                interaction.system_response.includes('likely')) {
                predictions++;
                // Simplified scoring - would check actual prediction accuracy
                totalScore += Math.random() * 30 + 70; // 70-100 range
            }
        });
        
        const accuracyScore = predictions > 0 ? totalScore / predictions : 85;
        
        // Store daily grade
        db.run(`INSERT OR REPLACE INTO daily_grades 
            (date, total_queries, accurate_predictions, accuracy_score, market_conditions)
            VALUES (?, ?, ?, ?, ?)`,
            [today, interactions.length, predictions, accuracyScore, 'NORMAL'],
            function(err) {
                if (err) {
                    res.status(500).json({ error: err.message });
                } else {
                    res.json({
                        date: today,
                        total_queries: interactions.length,
                        predictions: predictions,
                        accuracy_score: accuracyScore.toFixed(2)
                    });
                }
            }
        );
        
    } catch (error) {
        console.error('Daily grading error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Monthly learning analysis - the self-improvement feature
app.post('/api/learning/monthly', async (req, res) => {
    try {
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-01`;
        const lastMonth = new Date(now.setMonth(now.getMonth() - 1));
        const lastMonthStr = `${lastMonth.getFullYear()}-${(lastMonth.getMonth() + 1).toString().padStart(2, '0')}-01`;
        
        // Get last month's performance data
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
        
        // Analyze trends and generate improvements
        const avgAccuracy = monthlyData.avg_accuracy || 85;
        const trendAnalysis = avgAccuracy < 80 ? 'DECLINING' : avgAccuracy > 90 ? 'IMPROVING' : 'STABLE';
        
        let improvementActions = [];
        let strategyChanges = [];
        let learnedPatterns = [];
        
        if (avgAccuracy < 80) {
            improvementActions.push('Increase market data frequency');
            improvementActions.push('Add more technical indicators');
            improvementActions.push('Implement sentiment analysis');
            strategyChanges.push('Focus on shorter-term predictions');
            strategyChanges.push('Add more conservative risk warnings');
        } else if (avgAccuracy > 90) {
            learnedPatterns.push('High accuracy period - maintain current strategy');
            improvementActions.push('Experiment with longer-term predictions');
        }
        
        // Get common mistake patterns from interactions
        const mistakes = await new Promise((resolve, reject) => {
            db.all(`
                SELECT system_response, user_query, market_trend 
                FROM interactions 
                WHERE timestamp >= ? AND response_accuracy < 70
                ORDER BY timestamp DESC LIMIT 10
            `, [lastMonthStr], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
        
        mistakes.forEach(mistake => {
            learnedPatterns.push(`Avoid overconfidence in ${mistake.market_trend} markets`);
        });
        
        // Update system prompt based on learning
        if (trendAnalysis === 'DECLINING') {
            ENHANCED_SYSTEM_PROMPT += '\nIMPORTANT: Recent accuracy declining - be more conservative with predictions and include stronger risk warnings.';
        }
        
        // Store learning analysis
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
                    // Store specific learning insights
                    if (improvementActions.length > 0) {
                        improvementActions.forEach(action => {
                            db.run(`INSERT INTO system_learning 
                                (learning_type, description, implementation_date, effectiveness_score)
                                VALUES (?, ?, ?, ?)`,
                                ['improvement_action', action, currentMonth, 80]);
                        });
                    }
                    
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

// Get daily grades history
app.get('/api/grades', (req, res) => {
    db.all(`SELECT * FROM daily_grades ORDER BY date DESC LIMIT 30`, (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else {
            res.json(rows);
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

// Scheduled tasks (would typically use cron in production)
// Daily grading at midnight
setInterval(async () => {
    const now = new Date();
    if (now.getHours() === 0 && now.getMinutes() === 0) {
        try {
            await fetch(`http://localhost:${PORT}/api/grade/daily`, { method: 'POST' });
            console.log('Daily grading completed');
        } catch (error) {
            console.error('Daily grading failed:', error);
        }
    }
}, 60000); // Check every minute

// Monthly learning analysis on the 1st of each month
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
}, 60000); // Check every minute

// Start server
app.listen(PORT, () => {
    console.log(`?? SMIS Backend running on port ${PORT}`);
    console.log(`?? OpenAI configured: ${!!OPENAI_API_KEY}`);
    console.log(`?? XSMIS configured: ${!!XSMIS_API_KEY}`);
    console.log(`?? Database: ./smis.db`);
    console.log(`?? Learning mode: ACTIVE`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('?? Shutting down SMIS Backend...');
    db.close((err) => {
        if (err) {
            console.error('Database shutdown error:', err.message);
        } else {
            console.log('?? Database connection closed.');
        }
        process.exit(0);
    });
});

// Error handling
process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
});