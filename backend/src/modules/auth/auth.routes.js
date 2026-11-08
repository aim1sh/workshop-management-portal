import { Router } from 'express';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query } from '../../shared/db.js';
import { config } from '../../config/index.js';
import { validate } from '../../middleware/validate.js';
import { AuthError, ValidationError } from '../../shared/errors.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID } from '../../middleware/auth.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

router.post('/login', validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { rows } = await query(
      `SELECT u.id, u.email, u.password_hash, u.full_name, m.role, m.permissions, m.workshop_id
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id AND m.is_active = true
       WHERE u.email = $1`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      throw new AuthError('Invalid email or password');
    }

    const user = rows[0];
    const match = await bcryptjs.compare(password, user.password_hash);
    if (!match) {
      throw new AuthError('Invalid email or password');
    }

    const workshopId = user.workshop_id || DEFAULT_WORKSHOP_ID;
    const token = jwt.sign(
      { id: user.id, email: user.email, fullName: user.full_name },
      config.jwt.accessSecret,
      { expiresIn: config.jwt.accessExpiresIn }
    );

    const refreshToken = jwt.sign(
      { id: user.id, sessionToken: uuidv4() },
      config.jwt.refreshSecret,
      { expiresIn: config.jwt.refreshExpiresIn }
    );

    // Save refresh session in DB
    await query(
      `INSERT INTO refresh_sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
      [user.id, refreshToken]
    );

    res.cookie('access_token', token, {
      httpOnly: true,
      secure: config.cookie.secure,
      sameSite: config.cookie.sameSite,
      maxAge: 15 * 60 * 1000,
    });

    res.json({
      token,
      refreshToken,
      user: {
        id: user.id,
        name: user.full_name,
        email: user.email,
        role: user.role || 'owner',
        permissions: user.permissions || ['*'],
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    res.clearCookie('access_token');
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/session', async (req, res, next) => {
  try {
    const userId = req.user?.id || DEFAULT_USER_ID;
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;

    const { rows: userRows } = await query(
      `SELECT u.id, u.email, u.full_name, m.role, m.permissions
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $2
       WHERE u.id = $1`,
      [userId, workshopId]
    );

    const { rows: wsRows } = await query(
      `SELECT id, name, address, city, phone, email, timezone, currency_code, operating_hours
       FROM workshops WHERE id = $1`,
      [workshopId]
    );

    const user = userRows[0] || {
      id: DEFAULT_USER_ID,
      email: 'hassan@autocare.example',
      full_name: 'Hassan Ahmed',
      role: 'Workshop Owner',
      permissions: ['*'],
    };

    const ws = wsRows[0] || {
      name: 'AutoCare Workshop',
      address: '24 Main Boulevard, Gulberg III',
      city: 'Lahore',
      phone: '042 35761234',
      email: 'hello@autocare.example',
      operatingHours: '09:00 - 18:00 (Mon - Sat)',
    };

    res.json({
      user: {
        id: user.id,
        name: user.full_name,
        role: user.role || 'Workshop Owner',
        email: user.email,
        permissions: user.permissions || ['*'],
      },
      workshop: {
        id: ws.id,
        name: ws.name,
        address: ws.address,
        city: ws.city,
        phone: ws.phone,
        email: ws.email,
        operatingHours: ws.operating_hours,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
