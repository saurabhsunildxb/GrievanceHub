const prisma = require('../config/prisma');
const { comparePassword } = require('../utils/password');
const { signAccessToken } = require('../utils/jwt');
const { UnauthorizedError } = require('../utils/errors');

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    companyId: user.companyId,
    isActive: user.isActive,
    company: user.company
      ? {
          id: user.company.id,
          name: user.company.name,
          code: user.company.code,
        }
      : null,
  };
}

async function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const isPasswordValid = await comparePassword(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  if (user.role === 'CONTRACTOR' && (!user.companyId || !user.company?.isActive)) {
    throw new UnauthorizedError('Contractor company is inactive or unassigned');
  }

  const token = signAccessToken({
    sub: user.id,
    role: user.role,
    companyId: user.companyId,
  });

  return {
    token,
    user: sanitizeUser(user),
  };
}

async function getProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError('User account not found or inactive');
  }

  return sanitizeUser(user);
}

module.exports = {
  login,
  getProfile,
};
