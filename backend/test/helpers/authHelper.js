import jwt from 'jsonwebtoken';
import { config } from '../../src/config/index.js';

export const TEST_USERS = {
  owner: {
    id: '00000000-0000-0000-0000-000000000010',
    email: 'hassan@autocare.example',
    fullName: 'Hassan Ahmed',
  },
  tech_ali: {
    id: '00000000-0000-0000-0000-000000000011',
    email: 'ali@autocare.example',
    fullName: 'Ali Raza',
  },
  tech_usman: {
    id: '00000000-0000-0000-0000-000000000012',
    email: 'usman@autocare.example',
    fullName: 'Usman Shah',
  },
};

export function generateTestToken(user = TEST_USERS.owner, expiresIn = '1h') {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
    },
    config.jwt.accessSecret,
    { expiresIn }
  );
}

export const generateAuthToken = generateTestToken;

export function getAuthHeaders(user = TEST_USERS.owner, additionalHeaders = {}) {
  const token = generateTestToken(user);
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...additionalHeaders,
  };
}
