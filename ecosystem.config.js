module.exports = {
  apps: [{
    name: 'smis-backend',
    script: './server.js',
    cwd: '/home/deploy/smis-backend-new',
    env: {
      NODE_ENV: 'production'
    }
  }]
}
