const prisma = require('../config/prisma');
const { hashPassword } = require('../utils/password');
const {
  BadRequestError,
  ConflictError,
  NotFoundError,
} = require('../utils/errors');

const LEVEL_REQUIRED_ROLE = {
  LEVEL_1: 'LEVEL_1_OFFICER',
  LEVEL_2: 'LEVEL_2_OFFICER',
  LEVEL_3: 'LEVEL_3_OFFICER',
};

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  companyId: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  company: {
    select: { id: true, name: true, code: true },
  },
};

function parseHolidayDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new BadRequestError('Holiday date must be in YYYY-MM-DD format');
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new BadRequestError('Invalid calendar date for holiday');
  }
  return dt;
}

async function validateRoleCompany(role, companyId) {
  if (role === 'CONTRACTOR') {
    if (!companyId) {
      throw new BadRequestError('CONTRACTOR users must be assigned to a company');
    }
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, isActive: true },
    });
    if (!company) {
      throw new BadRequestError('Assigned contractor company does not exist');
    }
    return companyId;
  }

  if (companyId) {
    throw new BadRequestError(`Role ${role} cannot be assigned to a contractor company`);
  }
  return null;
}

async function listCompanies() {
  return prisma.company.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true,
      code: true,
      name: true,
      contactEmail: true,
      isActive: true,
    },
  });
}

async function listUsers() {
  return prisma.user.findMany({
    orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
    select: USER_PUBLIC_SELECT,
  });
}

async function createUser(payload) {
  const normalizedEmail = payload.email.trim().toLowerCase();
  const validCompanyId = await validateRoleCompany(payload.role, payload.companyId || null);
  const passwordHash = await hashPassword(payload.password);

  return prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      fullName: payload.fullName.trim(),
      role: payload.role,
      companyId: validCompanyId,
      isActive: payload.isActive ?? true,
    },
    select: USER_PUBLIC_SELECT,
  });
}

async function updateUser(userId, payload) {
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new NotFoundError('User not found');

  const nextRole = payload.role ?? existing.role;
  const nextCompanyId =
    payload.companyId !== undefined ? payload.companyId : existing.companyId;
  const validCompanyId = await validateRoleCompany(nextRole, nextCompanyId);

  const data = {
    ...(payload.fullName !== undefined ? { fullName: payload.fullName.trim() } : {}),
    ...(payload.role !== undefined ? { role: payload.role } : {}),
    companyId: validCompanyId,
    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
  };

  if (payload.password) {
    data.passwordHash = await hashPassword(payload.password);
  }

  return prisma.user.update({
    where: { id: userId },
    data,
    select: USER_PUBLIC_SELECT,
  });
}

async function validateCompanyIds(companyIds = []) {
  if (companyIds.length === 0) return [];
  const uniqueIds = [...new Set(companyIds)];
  const count = await prisma.company.count({
    where: { id: { in: uniqueIds } },
  });
  if (count !== uniqueIds.length) {
    throw new BadRequestError('One or more associated company IDs are invalid');
  }
  return uniqueIds;
}

async function listPackages() {
  return prisma.package.findMany({
    orderBy: { code: 'asc' },
    include: {
      companyPackages: {
        include: {
          company: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
}

async function createPackage(payload) {
  const companyIds = await validateCompanyIds(payload.companyIds || []);

  return prisma.package.create({
    data: {
      code: payload.code.trim().toUpperCase(),
      name: payload.name.trim(),
      description: payload.description?.trim() || null,
      isActive: payload.isActive ?? true,
      companyPackages: {
        create: companyIds.map((companyId) => ({ companyId })),
      },
    },
    include: {
      companyPackages: {
        include: {
          company: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });
}

async function updatePackage(packageId, payload) {
  const existing = await prisma.package.findUnique({ where: { id: packageId } });
  if (!existing) throw new NotFoundError('Package not found');

  const companyIds =
    payload.companyIds !== undefined ? await validateCompanyIds(payload.companyIds) : null;

  return prisma.$transaction(async (tx) => {
    if (companyIds !== null) {
      await tx.companyPackage.deleteMany({ where: { packageId } });
      if (companyIds.length > 0) {
        await tx.companyPackage.createMany({
          data: companyIds.map((companyId) => ({ packageId, companyId })),
        });
      }
    }

    return tx.package.update({
      where: { id: packageId },
      data: {
        ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
        ...(payload.description !== undefined
          ? { description: payload.description?.trim() || null }
          : {}),
        ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      },
      include: {
        companyPackages: {
          include: {
            company: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
  });
}

async function listHolidays() {
  return prisma.holiday.findMany({
    orderBy: { date: 'asc' },
  });
}

async function createHoliday(payload) {
  const date = parseHolidayDate(payload.date);

  const existing = await prisma.holiday.findUnique({ where: { date } });
  if (existing) {
    throw new ConflictError(`A holiday already exists for ${payload.date}`);
  }

  return prisma.holiday.create({
    data: {
      date,
      name: payload.name.trim(),
      description: payload.description?.trim() || null,
    },
  });
}

async function updateHoliday(holidayId, payload) {
  const existing = await prisma.holiday.findUnique({ where: { id: holidayId } });
  if (!existing) throw new NotFoundError('Holiday not found');

  const data = {
    ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
    ...(payload.description !== undefined
      ? { description: payload.description?.trim() || null }
      : {}),
  };

  if (payload.date !== undefined) {
    const parsedDate = parseHolidayDate(payload.date);
    const conflict = await prisma.holiday.findFirst({
      where: { date: parsedDate, id: { not: holidayId } },
    });
    if (conflict) {
      throw new ConflictError(`A holiday already exists for ${payload.date}`);
    }
    data.date = parsedDate;
  }

  return prisma.holiday.update({
    where: { id: holidayId },
    data,
  });
}

async function deleteHoliday(holidayId) {
  const existing = await prisma.holiday.findUnique({ where: { id: holidayId } });
  if (!existing) throw new NotFoundError('Holiday not found');

  await prisma.holiday.delete({ where: { id: holidayId } });
  return { deletedId: holidayId };
}

async function validateRoutingTarget({ packageId, level, targetOfficerId }) {
  if (packageId) {
    const pkg = await prisma.package.findUnique({ where: { id: packageId } });
    if (!pkg) throw new BadRequestError('Target package does not exist');
  }

  const officer = await prisma.user.findUnique({
    where: { id: targetOfficerId },
    select: { id: true, role: true, isActive: true },
  });

  if (!officer || !officer.isActive) {
    throw new BadRequestError('Target officer does not exist or is inactive');
  }

  const requiredRole = LEVEL_REQUIRED_ROLE[level];
  if (officer.role !== requiredRole) {
    throw new BadRequestError(
      `Routing rule for ${level} must target an officer with role ${requiredRole} (got ${officer.role})`
    );
  }
}

async function listRoutingRules() {
  return prisma.routingRule.findMany({
    orderBy: [{ level: 'asc' }, { priority: 'asc' }],
    include: {
      package: { select: { id: true, code: true, name: true } },
      targetOfficer: { select: { id: true, fullName: true, email: true, role: true } },
    },
  });
}

async function createRoutingRule(payload) {
  await validateRoutingTarget({
    packageId: payload.packageId || null,
    level: payload.level,
    targetOfficerId: payload.targetOfficerId,
  });

  return prisma.routingRule.create({
    data: {
      name: payload.name.trim(),
      packageId: payload.packageId || null,
      category: payload.category || null,
      level: payload.level,
      targetOfficerId: payload.targetOfficerId,
      slaWorkingDays: payload.slaWorkingDays,
      priority: payload.priority ?? 100,
      isActive: payload.isActive ?? true,
    },
    include: {
      package: { select: { id: true, code: true, name: true } },
      targetOfficer: { select: { id: true, fullName: true, email: true, role: true } },
    },
  });
}

async function updateRoutingRule(ruleId, payload) {
  const existing = await prisma.routingRule.findUnique({ where: { id: ruleId } });
  if (!existing) throw new NotFoundError('Routing rule not found');

  const nextLevel = payload.level ?? existing.level;
  const nextOfficerId = payload.targetOfficerId ?? existing.targetOfficerId;
  const nextPackageId =
    payload.packageId !== undefined ? payload.packageId : existing.packageId;

  await validateRoutingTarget({
    packageId: nextPackageId,
    level: nextLevel,
    targetOfficerId: nextOfficerId,
  });

  return prisma.routingRule.update({
    where: { id: ruleId },
    data: {
      ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
      packageId: nextPackageId,
      ...(payload.category !== undefined ? { category: payload.category || null } : {}),
      level: nextLevel,
      targetOfficerId: nextOfficerId,
      ...(payload.slaWorkingDays !== undefined ? { slaWorkingDays: payload.slaWorkingDays } : {}),
      ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    },
    include: {
      package: { select: { id: true, code: true, name: true } },
      targetOfficer: { select: { id: true, fullName: true, email: true, role: true } },
    },
  });
}

module.exports = {
  listCompanies,
  listUsers,
  createUser,
  updateUser,
  listPackages,
  createPackage,
  updatePackage,
  listHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  listRoutingRules,
  createRoutingRule,
  updateRoutingRule,
};
