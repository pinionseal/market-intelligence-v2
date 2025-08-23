# SMIS Server - Smart Market Intelligence System

A real-time cryptocurrency analysis platform with AI-powered market insights and comprehensive data aggregation.

## 🚀 Features

- **Real-time Market Data**: Live cryptocurrency prices, market cap, volume, and technical indicators
- **AI-Powered Analysis**: OpenAI integration for intelligent market analysis and responses
- **Technical Indicators**: RSI, MACD, support/resistance levels, and trend analysis
- **Multi-Source Data**: Aggregates data from multiple cryptocurrency APIs
- **RESTful API**: Clean API endpoints for frontend integration
- **WebSocket Support**: Real-time data streaming capabilities

## 📋 Prerequisites

- Node.js (v16 or higher)
- PM2 (process manager)
- Nginx (reverse proxy)
- OpenAI API key
- XSMIS Gateway API key

## 🛠️ Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/pinionseal/smis-server.git
   cd smis-server
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   nano .env
   ```

   Required environment variables:
   ```env
   OPENAI_API_KEY=sk-your-openai-api-key-here
   XSMIS_API_KEY=your-xsmis-gateway-api-key-here
   PORT=3001
   MODEL=gpt-4o-mini
   ```

4. **Start the server**
   ```bash
   # Development
   npm start
   
   # Production with PM2
   pm2 start server.js --name "smis-backend-new"
   pm2 save
   pm2 startup
   ```

## 🔧 Configuration

### Nginx Setup

Add this configuration to your nginx site config:

```nginx
# API endpoints
location /api/ {
    proxy_pass http://localhost:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
}

# Health check endpoint
location /api/health {
    proxy_pass http://localhost:3001/health;
    proxy_http_version 1.1;
}

# WebSocket support
location /ws {
    proxy_pass http://localhost:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

## 📊 API Endpoints

### Health Check
```
GET /health
```
Returns system health status and configuration.

### Chat Analysis
```
POST /api/chat
Content-Type: application/json

{
  "message": "What's the current Bitcoin trend?",
  "type": "analysis"
}
```

### Market Data Tools

The system provides several AI tools for market analysis:

- `get_market_overview` - Overall market statistics
- `get_crypto_price` - Individual cryptocurrency prices
- `get_onchain_data` - On-chain analytics
- `get_news` - Latest crypto news
- `get_technical_analysis` - Technical indicators

## 🔍 Troubleshooting

### Common Issues

**Backend Crash Loop**
```bash
# Check PM2 status
pm2 status

# View logs
pm2 logs smis-backend-new

# Restart with environment update
pm2 restart smis-backend-new --update-env
```

**API Connection Issues**
```bash
# Test health endpoint
curl http://localhost:3001/health

# Test through nginx
curl https://yourdomain.com/api/health

# Test chat endpoint
curl -X POST https://yourdomain.com/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"test","type":"system"}'
```

**Gateway Connection Failed**
- Verify `XSMIS_API_KEY` in `.env` file
- Test gateway directly: `curl -H "X-API-Key: YOUR_KEY" https://api.xsmis.com/overview`

### Health Check Responses

**Healthy System**
```json
{
  "status": "healthy",
  "openai_configured": true,
  "xsmis_configured": true,
  "timestamp": "2025-08-23T04:20:05.992Z"
}
```

**Configuration Issues**
- `openai_configured: false` - Check `OPENAI_API_KEY`
- `xsmis_configured: false` - Check `XSMIS_API_KEY`

## 🚀 Production Deployment

1. **Secure environment variables**
   ```bash
   chmod 600 .env
   chown deploy:deploy .env
   ```

2. **Configure PM2**
   ```bash
   pm2 start server.js --name "smis-backend-new" --env production
   pm2 save
   pm2 startup
   ```

3. **Monitor logs**
   ```bash
   pm2 monit
   pm2 logs smis-backend-new --lines 100
   ```

## 📝 Development

### Project Structure
```
├── server.js              # Main application server
├── .env                   # Environment variables
├── package.json           # Node.js dependencies
├── smis_data.db          # SQLite database
└── README.md             # This file
```

### Running in Development
```bash
# Install dependencies
npm install

# Start with auto-reload
npm run dev

# Or manually
node server.js
```

## 🔐 Security

- Environment variables are secured in `.env` file
- API keys are validated before use
- CORS headers configured for production
- Rate limiting implemented on endpoints

## 📈 Monitoring

Monitor system health via:
- Health endpoint: `/health`
- PM2 monitoring: `pm2 monit`
- Nginx access logs: `/var/log/nginx/access.log`
- Application logs: `pm2 logs smis-backend-new`

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📄 License

[Your License Here]

## 🆘 Support

For issues and support:
- Check the troubleshooting section above
- Review application logs via `pm2 logs`
- Verify environment configuration
- Test API endpoints individually

---

**Last Updated**: August 2025
**Version**: 1.0.0
