const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const crypto = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const JWT_SECRET = process.env.JWT_SECRET || 'cinema_tickets_2026';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access denied' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
}

// CREATE - Add Movie
app.post('/api/movies', authenticateToken, async (req, res) => {
  const { title, director, genre, duration, rating, release_date, poster_url, synopsis } = req.body;
  if (!title || !director || !genre || !duration || !release_date || !synopsis) {
    return res.status(400).json({ error: 'Required fields missing' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO movies(title, director, genre, duration, rating, release_date, poster_url, synopsis, user_id)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [title, director, genre, duration, rating || null, release_date, poster_url || null, synopsis, req.user.userId]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add movie' });
  }
});

// READ all movies
app.get('/api/movies', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM movies WHERE user_id = $1 ORDER BY release_date DESC', [req.user.userId]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch movies' });
  }
});

// CREATE - Book Tickets
app.post('/api/bookings', authenticateToken, async (req, res) => {
  const { movie_id, show_date, show_time, seats, total_price } = req.body;
  if (!movie_id || !show_date || !show_time || !seats || !total_price) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    // Generate unique booking code
    const bookingCode = 'BK' + crypto.randomBytes(4).toString('hex').toUpperCase();
    
    const result = await pool.query(
      `INSERT INTO bookings(movie_id, show_date, show_time, seats, total_price, booking_code, user_id)
       VALUES($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [movie_id, show_date, show_time, seats, total_price, bookingCode, req.user.userId]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create booking' });
  }
});

// READ all bookings
app.get('/api/bookings', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT b.*, m.title as movie_title 
       FROM bookings b 
       JOIN movies m ON b.movie_id = m.id 
       WHERE b.user_id = $1 
       ORDER BY b.created_at DESC`,
      [req.user.userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// UPDATE movie
app.put('/api/movies/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { title, director, genre, duration, rating, release_date, poster_url, synopsis } = req.body;
  if (!title || !director || !genre || !duration || !release_date || !synopsis) {
    return res.status(400).json({ error: 'Required fields missing' });
  }

  try {
    const result = await pool.query(
      `UPDATE movies SET title=$1, director=$2, genre=$3, duration=$4, rating=$5, release_date=$6, poster_url=$7, synopsis=$8
       WHERE id=$9 AND user_id=$10 RETURNING *`,
      [title, director, genre, duration, rating || null, release_date, poster_url || null, synopsis, id, req.user.userId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Movie not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update movie' });
  }
});

// DELETE movie
app.delete('/api/movies/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query('DELETE FROM movies WHERE id = $1 AND user_id = $2 RETURNING id', [id, req.user.userId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Movie not found' });
    res.json({ message: 'Movie deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete movie' });
  }
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => console.log(`🎫 Ticket service running on port ${PORT}`));