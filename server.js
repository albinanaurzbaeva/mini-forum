const express = require('express');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const topicsRoutes = require('./routes/topics');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());
app.use(express.static('public'));

app.use('/api/auth', authRoutes);
app.use('/api', topicsRoutes);

app.listen(PORT, () => {
  console.log(`Мини-форум запущен: http://localhost:${PORT}`);
});