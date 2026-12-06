const prisma = require('../config/prisma');
const { getOfficerLevel } = require('../middleware/authorize');
const {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} = require('../utils/errors');
const {
  addIndianWorkingDays,
  countIndianWorkingDaysBetween,
  getEffectiveSlaStart,
  toISTParts,
} = require('../utils/istTime');
const { getEffectiveNow } = require('../utils/testClock');
const { queueNotification } = require('./notificationService');

const NEXT_LEVEL_MAP = {
  LEVEL_1: 'LEVEL_2',
  LEVEL_2: 'LEVEL_3',
};

const LEVEL_TO_ROLE_MAP = {
  LEVEL_1: 'LEVEL_1_OFFICER',
  LEVEL_2: 'LEVEL_2_OFFICER',
  LEVEL_3: 'LEVEL_3_OFFICER',
};

const DEFAULT_SLA_DAYS = {
  LEVEL_1: 7,
  LEVEL_2: 5,
  LEVEL_3: 5,
};

const LEVEL_1_ACK_WORKING_DAYS = 2;

const GRIEVANCE_DETAIL_SELECT = {
  id: true,
  grievanceNumber: true,
  companyId: true,
  packageId: true,
  submittedById: true,
  assignedOfficerId: true,
  category: true,
  subject: true,
  description: true,
  amount: true,
  relatedReference: true,
  attachments: true,
  linkedGrievanceId: true,
  linkedGrievance: {
    select: { id: true, grievanceNumber: true, subject: true, status: true },
  },
  currentLevel: true,
  status: true,
  originalDeadline: true,
  currentDeadline: true,
  acknowledgementDeadline: true,
  resolutionDeadline: true,
  submittedAt: true,
  acknowledgedAt: true,
  resolvedAt: true,
  escalatedAt: true,
  escalationCount: true,
  disputedAt: true,
  reopenedAt: true,
  closedAt: true,
  resolutionSummary: true,
  disputeReason: true,
  createdAt: true,
  updatedAt: true,
  company: {
    select: { id: true, name: true, code: true },
  },
  package: {
    select: { id: true, name: true, code: true },
  },
  submittedBy: {
    select: { id: true, fullName: true, email: true, role: true },
  },
  assignedOfficer: {
    select: { id: true, fullName: true, email: true, role: true },
  },
  pauses: {
    orderBy: { pausedAt: 'asc' },
    select: {
      id: true,
      reason: true,
      pausedAt: true,
      resumedAt: true,
      pausedWorkingDays: true,
    },
  },
  history: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      grievanceId: true,
      actorId: true,
      action: true,
      fromStatus: true,
      toStatus: true,
      fromLevel: true,
      toLevel: true,
      comment: true,
      createdAt: true,
      actor: {
        select: { id: true, fullName: true, role: true },
      },
    },
  },
};

const GRIEVANCE_LIST_SELECT = {
  id: true,
  grievanceNumber: true,
  companyId: true,
  packageId: true,
  assignedOfficerId: true,
  category: true,
  subject: true,
  amount: true,
  relatedReference: true,
  currentLevel: true,
  status: true,
  originalDeadline: true,
  currentDeadline: true,
  resolutionDeadline: true,
  escalatedAt: true,
  escalationCount: true,
  submittedAt: true,
  acknowledgedAt: true,
  resolvedAt: true,
  closedAt: true,
  company: {
    select: { id: true, name: true, code: true },
  },
  package: {
    select: { id: true, name: true, code: true },
  },
  assignedOfficer: {
    select: { id: true, fullName: true, role: true },
  },
};

async function getHolidayIsoSet(tx) {
  const holidays = await tx.holiday.findMany({
    select: { date: true },
  });
  return new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
}

async function resolveRoutingForLevel(tx, { packageId, category, level }) {
  const rules = await tx.routingRule.findMany({
    where: {
      isActive: true,
      level,
      OR: [{ packageId }, { packageId: null }],
      AND: [{ OR: [{ category }, { category: null }] }],
    },
    include: {
      targetOfficer: {
        select: { id: true, email: true, fullName: true, isActive: true },
      },
    },
    orderBy: { priority: 'asc' },
  });

  const activeRules = rules.filter((r) => r.targetOfficer && r.targetOfficer.isActive);

  if (activeRules.length > 0) {
    activeRules.sort((a, b) => {
      const scoreA = (a.packageId ? 2 : 0) + (a.category ? 1 : 0);
      const scoreB = (b.packageId ? 2 : 0) + (b.category ? 1 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.priority - b.priority;
    });

    return {
      officerId: activeRules[0].targetOfficerId,
      officerEmail: activeRules[0].targetOfficer.email,
      slaWorkingDays: activeRules[0].slaWorkingDays,
    };
  }

  const fallbackRole = LEVEL_TO_ROLE_MAP[level];
  const fallbackOfficer = await tx.user.findFirst({
    where: { role: fallbackRole, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true, email: true },
  });

  return {
    officerId: fallbackOfficer ? fallbackOfficer.id : null,
    officerEmail: fallbackOfficer ? fallbackOfficer.email : null,
    slaWorkingDays: DEFAULT_SLA_DAYS[level] || 5,
  };
}

async function captureRoutingSnapshot(tx, { packageId, category }) {
  const [LEVEL_1, LEVEL_2, LEVEL_3] = await Promise.all([
    resolveRoutingForLevel(tx, { packageId, category, level: 'LEVEL_1' }),
    resolveRoutingForLevel(tx, { packageId, category, level: 'LEVEL_2' }),
    resolveRoutingForLevel(tx, { packageId, category, level: 'LEVEL_3' }),
  ]);
  return { LEVEL_1, LEVEL_2, LEVEL_3 };
}

async function generateGrievanceNumber(tx, now) {
  const { year } = toISTParts(now);
  const prefix = `GRV-${year}-`;

  const latest = await tx.grievance.findFirst({
    where: { grievanceNumber: { startsWith: prefix } },
    orderBy: { grievanceNumber: 'desc' },
    select: { grievanceNumber: true },
  });

  let nextSeq = 1;
  if (latest) {
    const tail = Number(latest.grievanceNumber.slice(prefix.length));
    if (!Number.isNaN(tail)) {
      nextSeq = tail + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

function buildScopeWhere(user) {
  if (user.role === 'CONTRACTOR') {
    return { companyId: user.companyId };
  }

  const officerLevel = getOfficerLevel(user.role);
  if (officerLevel) {
    return {
      currentLevel: officerLevel,
      OR: [{ assignedOfficerId: user.id }, { assignedOfficerId: null }],
    };
  }

  return {};
}

function assertCanAccessGrievance(user, grievance) {
  if (user.role === 'ADMIN') {
    return;
  }

  if (user.role === 'CONTRACTOR') {
    if (grievance.companyId !== user.companyId) {
      throw new ForbiddenError('Access denied: grievance belongs to another company');
    }
    return;
  }

  const officerLevel = getOfficerLevel(user.role);
  if (officerLevel) {
    const levelMatches = grievance.currentLevel === officerLevel;
    const assigneeMatches =
      grievance.assignedOfficerId === user.id || grievance.assignedOfficerId === null;

    if (!levelMatches || !assigneeMatches) {
      throw new ForbiddenError('Access denied: grievance is outside your officer level or assignment scope');
    }
    return;
  }

  throw new ForbiddenError('Access denied');
}

function assertOfficerOrAdmin(user) {
  if (user.role === 'CONTRACTOR') {
    throw new ForbiddenError('Only officers or administrators can perform this action');
  }
}

function assertContractorOwner(user, grievance) {
  if (user.role !== 'CONTRACTOR' || grievance.companyId !== user.companyId) {
    throw new ForbiddenError('Only the submitting contractor company can perform this action');
  }
}

async function createGrievance(user, payload) {
  if (user.role !== 'CONTRACTOR') {
    throw new ForbiddenError('Only contractor accounts can submit grievances');
  }

  if (!user.companyId) {
    throw new ForbiddenError('Contractor account is not linked to a company');
  }

  const pkg = await prisma.package.findUnique({
    where: { id: payload.packageId },
    include: { companyPackages: { select: { companyId: true } } },
  });

  if (!pkg || !pkg.isActive) {
    throw new BadRequestError('Selected project package is invalid or inactive');
  }

  if (
    pkg.companyPackages.length > 0 &&
    !pkg.companyPackages.some((cp) => cp.companyId === user.companyId)
  ) {
    throw new ForbiddenError('Selected package is not associated with your contractor company');
  }

  const now = payload.submittedAt ? new Date(payload.submittedAt) : await getEffectiveNow();

  if (payload.linkedGrievanceId) {
    const linked = await prisma.grievance.findUnique({
      where: { id: payload.linkedGrievanceId },
      select: { id: true, companyId: true },
    });
    if (!linked || linked.companyId !== user.companyId) {
      throw new BadRequestError('Linked grievance does not exist in your company');
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const holidayIsoSet = await getHolidayIsoSet(tx);
    const routingSnapshot = await captureRoutingSnapshot(tx, {
      packageId: payload.packageId,
      category: payload.category,
    });
    const { officerId, officerEmail, slaWorkingDays } = routingSnapshot.LEVEL_1;

    const grievanceNumber = await generateGrievanceNumber(tx, now);
    const effectiveStart = getEffectiveSlaStart(now, holidayIsoSet);
    const acknowledgementDeadline = addIndianWorkingDays(
      effectiveStart,
      LEVEL_1_ACK_WORKING_DAYS,
      holidayIsoSet
    );
    const initialDeadline = addIndianWorkingDays(effectiveStart, slaWorkingDays, holidayIsoSet);

    const grievance = await tx.grievance.create({
      data: {
        grievanceNumber,
        companyId: user.companyId,
        packageId: payload.packageId,
        submittedById: user.id,
        assignedOfficerId: officerId,
        category: payload.category,
        subject: payload.subject,
        description: payload.description,
        amount: payload.amount !== undefined && payload.amount !== null ? payload.amount : null,
        relatedReference: payload.relatedReference || null,
        attachments: payload.attachments || [],
        linkedGrievanceId: payload.linkedGrievanceId || null,
        routingSnapshot,
        currentLevel: 'LEVEL_1',
        status: 'SUBMITTED',
        acknowledgementDeadline,
        originalDeadline: initialDeadline,
        currentDeadline: initialDeadline,
        submittedAt: now,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId: grievance.id,
        actorId: user.id,
        action: 'SUBMITTED',
        fromStatus: null,
        toStatus: 'SUBMITTED',
        fromLevel: null,
        toLevel: 'LEVEL_1',
        comment: `Grievance ${grievanceNumber} submitted for ${pkg.name}`,
        createdAt: now,
      },
    });

    await queueNotification(tx, {
      userId: user.id,
      grievanceId: grievance.id,
      title: `Grievance Submitted: ${grievanceNumber}`,
      message: `Your grievance "${grievance.subject}" has been logged.`,
      type: 'GRIEVANCE_SUBMITTED',
      recipientEmail: user.email,
      dedupeKey: `submitted:${grievance.id}:${user.id}`,
    });

    if (officerId) {
      await queueNotification(tx, {
        userId: officerId,
        grievanceId: grievance.id,
        title: `New Grievance Assigned: ${grievanceNumber}`,
        message: `${grievance.subject} (${grievance.category})`,
        type: 'GRIEVANCE_ASSIGNED',
        recipientEmail: officerEmail,
        dedupeKey: `assigned:${grievance.id}:${officerId}`,
      });
    }

    return tx.grievance.findUnique({
      where: { id: grievance.id },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });

  return created;
}

async function listGrievances(user, query) {
  const {
    page = 1,
    limit = 10,
    search,
    status,
    category,
    packageId,
    deadlineBefore,
    deadlineAfter,
  } = query;

  const scopeWhere = buildScopeWhere(user);
  const filters = [scopeWhere];

  if (status) filters.push({ status });
  if (category) filters.push({ category });
  if (packageId) filters.push({ packageId });

  if (deadlineBefore || deadlineAfter) {
    const deadlineFilter = {};
    if (deadlineBefore) deadlineFilter.lte = new Date(deadlineBefore);
    if (deadlineAfter) deadlineFilter.gte = new Date(deadlineAfter);
    filters.push({ currentDeadline: deadlineFilter });
  }

  if (search && search.trim()) {
    const term = search.trim();
    filters.push({
      OR: [
        { grievanceNumber: { contains: term, mode: 'insensitive' } },
        { subject: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { relatedReference: { contains: term, mode: 'insensitive' } },
      ],
    });
  }

  const where = filters.length === 1 ? filters[0] : { AND: filters };
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.grievance.findMany({
      where,
      skip,
      take: limit,
      orderBy: { submittedAt: 'desc' },
      select: GRIEVANCE_LIST_SELECT,
    }),
    prisma.grievance.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getGrievanceById(user, grievanceId) {
  const grievance = await prisma.grievance.findUnique({
    where: { id: grievanceId },
    select: GRIEVANCE_DETAIL_SELECT,
  });

  if (!grievance) {
    throw new NotFoundError('Grievance not found');
  }

  assertCanAccessGrievance(user, grievance);
  return grievance;
}

async function acknowledgeGrievance(user, grievanceId, { comment } = {}) {
  assertOfficerOrAdmin(user);

  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { submittedBy: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertCanAccessGrievance(user, grievance);

    if (grievance.status !== 'SUBMITTED') {
      throw new BadRequestError(`Cannot acknowledge grievance in status ${grievance.status}`);
    }

    const now = await getEffectiveNow();
    await tx.grievance.update({
      where: { id: grievanceId },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: now,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'ACKNOWLEDGED',
        fromStatus: 'SUBMITTED',
        toStatus: 'ACKNOWLEDGED',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: comment || 'Grievance acknowledged by officer',
        createdAt: now,
      },
    });

    await queueNotification(tx, {
      userId: grievance.submittedById,
      grievanceId,
      title: `Grievance Acknowledged: ${grievance.grievanceNumber}`,
      message: 'Your grievance has been acknowledged and queued for review.',
      type: 'GRIEVANCE_ACKNOWLEDGED',
      recipientEmail: grievance.submittedBy?.email,
      dedupeKey: `acknowledged:${grievanceId}`,
    });

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function startReview(user, grievanceId, { comment } = {}) {
  assertOfficerOrAdmin(user);

  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { submittedBy: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertCanAccessGrievance(user, grievance);

    const allowedFrom = ['ACKNOWLEDGED', 'REOPENED', 'ESCALATED'];
    if (!allowedFrom.includes(grievance.status)) {
      throw new BadRequestError(`Cannot start review from status ${grievance.status}`);
    }

    const now = await getEffectiveNow();
    await tx.grievance.update({
      where: { id: grievanceId },
      data: { status: 'UNDER_REVIEW' },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'STATUS_CHANGED',
        fromStatus: grievance.status,
        toStatus: 'UNDER_REVIEW',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: comment || 'Investigation started (Under review)',
        createdAt: now,
      },
    });

    await queueNotification(tx, {
      userId: grievance.submittedById,
      grievanceId,
      title: `Review Started: ${grievance.grievanceNumber}`,
      message: 'Your grievance is now under officer review.',
      type: 'SYSTEM',
      recipientEmail: grievance.submittedBy?.email,
    });

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function requestInfo(user, grievanceId, { message }, nowArg) {
  assertOfficerOrAdmin(user);
  const now = nowArg || (await getEffectiveNow());

  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { submittedBy: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertCanAccessGrievance(user, grievance);

    if (grievance.status !== 'UNDER_REVIEW') {
      throw new BadRequestError(
        `Can only request information when status is UNDER_REVIEW (current: ${grievance.status})`
      );
    }

    const existingActivePause = await tx.grievancePause.findFirst({
      where: { grievanceId, resumedAt: null },
    });
    if (existingActivePause) {
      throw new ConflictError('Grievance already has an active SLA pause');
    }

    await tx.grievance.update({
      where: { id: grievanceId },
      data: { status: 'AWAITING_CONTRACTOR' },
    });

    await tx.grievancePause.create({
      data: {
        grievanceId,
        pausedById: user.id,
        reason: message,
        pausedAt: now,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'INFO_REQUESTED',
        fromStatus: 'UNDER_REVIEW',
        toStatus: 'AWAITING_CONTRACTOR',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: `${message} (SLA paused)`,
        createdAt: now,
      },
    });

    await queueNotification(tx, {
      userId: grievance.submittedById,
      grievanceId,
      title: `Information Requested: ${grievance.grievanceNumber}`,
      message,
      type: 'SYSTEM',
      recipientEmail: grievance.submittedBy?.email,
    });

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function respondToInfo(user, grievanceId, { message }, nowArg) {
  const now = nowArg || (await getEffectiveNow());
  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { assignedOfficer: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertContractorOwner(user, grievance);

    if (grievance.status !== 'AWAITING_CONTRACTOR') {
      throw new BadRequestError(
        `Cannot submit contractor response when status is ${grievance.status}`
      );
    }

    const holidayIsoSet = await getHolidayIsoSet(tx);
    const activePause = await tx.grievancePause.findFirst({
      where: { grievanceId, resumedAt: null },
      orderBy: { pausedAt: 'desc' },
    });

    let updatedDeadline = grievance.currentDeadline;
    let pauseNote = '';

    if (activePause) {
      const pausedWorkingDays = countIndianWorkingDaysBetween(
        activePause.pausedAt,
        now,
        holidayIsoSet
      );

      if (pausedWorkingDays > 0) {
        updatedDeadline = addIndianWorkingDays(
          grievance.currentDeadline,
          pausedWorkingDays,
          holidayIsoSet
        );
      } else if (now > activePause.pausedAt) {
        const diffMs = now.getTime() - activePause.pausedAt.getTime();
        updatedDeadline = new Date(grievance.currentDeadline.getTime() + diffMs);
      }

      await tx.grievancePause.update({
        where: { id: activePause.id },
        data: {
          resumedAt: now,
          resumedById: user.id,
          pausedWorkingDays,
        },
      });

      pauseNote = ` (SLA resumed; extended by ${pausedWorkingDays} working day(s))`;
    }

    await tx.grievance.update({
      where: { id: grievanceId },
      data: {
        status: 'UNDER_REVIEW',
        currentDeadline: updatedDeadline,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'INFO_PROVIDED',
        fromStatus: 'AWAITING_CONTRACTOR',
        toStatus: 'UNDER_REVIEW',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: `${message}${pauseNote}`,
        createdAt: now,
      },
    });

    if (grievance.assignedOfficerId) {
      await queueNotification(tx, {
        userId: grievance.assignedOfficerId,
        grievanceId,
        title: `Contractor Responded: ${grievance.grievanceNumber}`,
        message,
        type: 'SYSTEM',
        recipientEmail: grievance.assignedOfficer?.email,
      });
    }

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function addPublicResponse(user, grievanceId, { message }) {
  assertOfficerOrAdmin(user);

  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { submittedBy: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertCanAccessGrievance(user, grievance);

    if (grievance.status === 'CLOSED') {
      throw new BadRequestError('Cannot add public response to a closed grievance');
    }

    const now = new Date();
    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'PUBLIC_RESPONSE',
        fromStatus: grievance.status,
        toStatus: grievance.status,
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: message,
        createdAt: now,
      },
    });

    await queueNotification(tx, {
      userId: grievance.submittedById,
      grievanceId,
      title: `New Officer Response: ${grievance.grievanceNumber}`,
      message,
      type: 'SYSTEM',
      recipientEmail: grievance.submittedBy?.email,
    });

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function resolveGrievance(user, grievanceId, { resolutionSummary }, nowArg) {
  assertOfficerOrAdmin(user);
  const now = nowArg || (await getEffectiveNow());

  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { submittedBy: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertCanAccessGrievance(user, grievance);

    if (grievance.status !== 'UNDER_REVIEW') {
      throw new BadRequestError(
        `Can only resolve a grievance in UNDER_REVIEW status (current: ${grievance.status})`
      );
    }

    const holidayIsoSet = await getHolidayIsoSet(tx);
    const resolutionDeadline = addIndianWorkingDays(now, 10, holidayIsoSet);

    await tx.grievance.update({
      where: { id: grievanceId },
      data: {
        status: 'RESOLVED',
        resolvedAt: now,
        resolutionSummary,
        resolutionDeadline,
        currentDeadline: resolutionDeadline,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'RESOLVED',
        fromStatus: 'UNDER_REVIEW',
        toStatus: 'RESOLVED',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: resolutionSummary,
        createdAt: now,
      },
    });

    await queueNotification(tx, {
      userId: grievance.submittedById,
      grievanceId,
      title: `Grievance Resolved: ${grievance.grievanceNumber}`,
      message: 'Your grievance has been resolved. Please accept or dispute within 10 working days.',
      type: 'GRIEVANCE_RESOLVED',
      recipientEmail: grievance.submittedBy?.email,
    });

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function acceptResolution(user, grievanceId, { comment } = {}) {
  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { assignedOfficer: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertContractorOwner(user, grievance);

    if (grievance.status !== 'RESOLVED') {
      throw new BadRequestError(
        `Can only accept resolution when status is RESOLVED (current: ${grievance.status})`
      );
    }

    const now = await getEffectiveNow();
    await tx.grievance.update({
      where: { id: grievanceId },
      data: {
        status: 'CLOSED',
        closedAt: now,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'ACCEPTED',
        fromStatus: 'RESOLVED',
        toStatus: 'CLOSED',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: comment || 'Contractor accepted the resolution',
        createdAt: now,
      },
    });

    if (grievance.assignedOfficerId) {
      await queueNotification(tx, {
        userId: grievance.assignedOfficerId,
        grievanceId,
        title: `Resolution Accepted: ${grievance.grievanceNumber}`,
        message: 'Contractor accepted the resolution and the grievance is now closed.',
        type: 'SYSTEM',
        recipientEmail: grievance.assignedOfficer?.email,
        dedupeKey: `accepted:${grievanceId}`,
      });
    }

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function disputeResolution(user, grievanceId, { reason }, nowArg) {
  const now = nowArg || (await getEffectiveNow());
  return prisma.$transaction(async (tx) => {
    const grievance = await tx.grievance.findUnique({
      where: { id: grievanceId },
      include: { assignedOfficer: { select: { email: true } } },
    });
    if (!grievance) throw new NotFoundError('Grievance not found');
    assertContractorOwner(user, grievance);

    if (grievance.status !== 'RESOLVED') {
      throw new BadRequestError(
        `Can only dispute resolution when status is RESOLVED (current: ${grievance.status})`
      );
    }

    if (grievance.resolutionDeadline && now > grievance.resolutionDeadline) {
      throw new BadRequestError('Dispute period (10 working days) has expired');
    }

    const holidayIsoSet = await getHolidayIsoSet(tx);
    const reopenedDeadline = addIndianWorkingDays(now, 5, holidayIsoSet);

    await tx.grievance.update({
      where: { id: grievanceId },
      data: {
        status: 'REOPENED',
        disputedAt: now,
        reopenedAt: now,
        disputeReason: reason,
        currentDeadline: reopenedDeadline,
      },
    });

    await tx.grievanceHistory.create({
      data: {
        grievanceId,
        actorId: user.id,
        action: 'DISPUTED',
        fromStatus: 'RESOLVED',
        toStatus: 'REOPENED',
        fromLevel: grievance.currentLevel,
        toLevel: grievance.currentLevel,
        comment: reason,
        createdAt: now,
      },
    });

    if (grievance.assignedOfficerId) {
      await queueNotification(tx, {
        userId: grievance.assignedOfficerId,
        grievanceId,
        title: `Resolution Disputed: ${grievance.grievanceNumber}`,
        message: reason,
        type: 'SYSTEM',
        recipientEmail: grievance.assignedOfficer?.email,
      });
    }

    return tx.grievance.findUnique({
      where: { id: grievanceId },
      select: GRIEVANCE_DETAIL_SELECT,
    });
  });
}

async function checkAcknowledgementSlaBreaches(asOfDateArg) {
  const asOfDate = asOfDateArg || (await getEffectiveNow());
  const candidates = await prisma.grievance.findMany({
    where: {
      status: 'SUBMITTED',
      acknowledgedAt: null,
      acknowledgementDeadline: { lt: asOfDate },
      pauses: { none: { resumedAt: null } },
      history: {
        none: {
          action: 'BREACHED',
          fromStatus: 'SUBMITTED',
          toStatus: 'SUBMITTED',
        },
      },
    },
    include: {
      assignedOfficer: { select: { id: true, email: true } },
    },
  });

  const breachedIds = [];

  for (const g of candidates) {
    await prisma.$transaction(async (tx) => {
      const stillPending = await tx.grievance.findFirst({
        where: {
          id: g.id,
          status: 'SUBMITTED',
          acknowledgedAt: null,
          acknowledgementDeadline: { lt: asOfDate },
          history: {
            none: {
              action: 'BREACHED',
              fromStatus: 'SUBMITTED',
              toStatus: 'SUBMITTED',
            },
          },
        },
        select: { id: true },
      });

      if (!stillPending) return;

      await tx.grievanceHistory.create({
        data: {
          grievanceId: g.id,
          actorId: null,
          action: 'BREACHED',
          fromStatus: 'SUBMITTED',
          toStatus: 'SUBMITTED',
          fromLevel: g.currentLevel,
          toLevel: g.currentLevel,
          comment: 'Level 1 acknowledgement SLA (2 working days) missed',
          createdAt: asOfDate,
        },
      });

      if (g.assignedOfficerId) {
        await queueNotification(tx, {
          userId: g.assignedOfficerId,
          grievanceId: g.id,
          title: `Acknowledgement SLA Missed: ${g.grievanceNumber}`,
          message: 'Grievance has exceeded the 2-working-day Level 1 acknowledgement SLA.',
          type: 'SLA_WARNING',
          recipientEmail: g.assignedOfficer?.email,
          dedupeKey: `ack-breach:${g.id}:officer:${g.assignedOfficerId}`,
        });
      }

      const admins = await tx.user.findMany({
        where: { role: 'ADMIN', isActive: true },
        select: { id: true, email: true },
      });
      for (const admin of admins) {
        await queueNotification(tx, {
          userId: admin.id,
          grievanceId: g.id,
          title: `Acknowledgement SLA Missed: ${g.grievanceNumber}`,
          message: `Grievance ${g.grievanceNumber} missed its 2-working-day Level 1 acknowledgement deadline.`,
          type: 'SLA_WARNING',
          recipientEmail: admin.email,
          dedupeKey: `ack-breach:${g.id}:admin:${admin.id}`,
        });
      }

      breachedIds.push(g.id);
    });
  }

  return { breachedCount: breachedIds.length, breachedIds };
}

async function escalateOverdueGrievances(asOfDateArg) {
  const asOfDate = asOfDateArg || (await getEffectiveNow());
  const candidates = await prisma.grievance.findMany({
    where: {
      currentLevel: { in: ['LEVEL_1', 'LEVEL_2', 'LEVEL_3'] },
      status: { in: ['SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'ESCALATED', 'REOPENED'] },
      currentDeadline: { lt: asOfDate },
      pauses: { none: { resumedAt: null } },
    },
    include: {
      submittedBy: { select: { email: true } },
      assignedOfficer: { select: { id: true, email: true } },
    },
  });

  const escalatedIds = [];
  const breachedIds = [];

  for (const g of candidates) {
    if (g.currentLevel === 'LEVEL_3') {
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.grievance.updateMany({
          where: {
            id: g.id,
            currentLevel: 'LEVEL_3',
            status: g.status,
            currentDeadline: { lt: asOfDate },
          },
          data: {
            status: 'BREACHED',
          },
        });

        if (claimed.count === 0) return;

        await tx.grievanceHistory.create({
          data: {
            grievanceId: g.id,
            actorId: null,
            action: 'BREACHED',
            fromStatus: g.status,
            toStatus: 'BREACHED',
            fromLevel: 'LEVEL_3',
            toLevel: 'LEVEL_3',
            comment: 'Level 3 SLA deadline expired; grievance marked BREACHED',
            createdAt: asOfDate,
          },
        });

        if (g.assignedOfficerId) {
          await queueNotification(tx, {
            userId: g.assignedOfficerId,
            grievanceId: g.id,
            title: `SLA Breached: ${g.grievanceNumber}`,
            message: 'Level 3 SLA deadline expired; grievance is now marked BREACHED.',
            type: 'SLA_WARNING',
            recipientEmail: g.assignedOfficer?.email,
            dedupeKey: `breach:${g.id}:officer:${g.assignedOfficerId}`,
          });
        }

        await queueNotification(tx, {
          userId: g.submittedById,
          grievanceId: g.id,
          title: `Grievance SLA Breached: ${g.grievanceNumber}`,
          message: 'Your grievance has exceeded the Level 3 SLA deadline and is marked BREACHED.',
          type: 'SLA_WARNING',
          recipientEmail: g.submittedBy?.email,
          dedupeKey: `breach:${g.id}:contractor:${g.submittedById}`,
        });

        const admins = await tx.user.findMany({
          where: { role: 'ADMIN', isActive: true },
          select: { id: true, email: true },
        });
        for (const admin of admins) {
          await queueNotification(tx, {
            userId: admin.id,
            grievanceId: g.id,
            title: `Level 3 SLA Breached: ${g.grievanceNumber}`,
            message: `Grievance ${g.grievanceNumber} has breached Level 3 SLA.`,
            type: 'SLA_WARNING',
            recipientEmail: admin.email,
            dedupeKey: `breach:${g.id}:admin:${admin.id}`,
          });
        }

        breachedIds.push(g.id);
      });
      continue;
    }

    const nextLevel = NEXT_LEVEL_MAP[g.currentLevel];
    if (!nextLevel) continue;

    await prisma.$transaction(async (tx) => {
      const holidayIsoSet = await getHolidayIsoSet(tx);
      const snapshotRoute =
        g.routingSnapshot && typeof g.routingSnapshot === 'object'
          ? g.routingSnapshot[nextLevel]
          : null;

      let resolvedRoute = null;
      if (snapshotRoute && snapshotRoute.officerId) {
        const snapOfficer = await tx.user.findUnique({
          where: { id: snapshotRoute.officerId },
          select: { id: true, email: true, isActive: true },
        });
        if (snapOfficer && snapOfficer.isActive) {
          resolvedRoute = {
            officerId: snapOfficer.id,
            officerEmail: snapOfficer.email,
            slaWorkingDays: snapshotRoute.slaWorkingDays || DEFAULT_SLA_DAYS[nextLevel] || 5,
          };
        }
      }

      if (!resolvedRoute) {
        resolvedRoute = await resolveRoutingForLevel(tx, {
          packageId: g.packageId,
          category: g.category,
          level: nextLevel,
        });
      }

      const { officerId, officerEmail, slaWorkingDays } = resolvedRoute;

      const nextDeadline = addIndianWorkingDays(asOfDate, slaWorkingDays, holidayIsoSet);

      // Atomic conditional update prevents duplicate escalation across concurrent workers
      const claimed = await tx.grievance.updateMany({
        where: {
          id: g.id,
          currentLevel: g.currentLevel,
          status: g.status,
          currentDeadline: { lt: asOfDate },
        },
        data: {
          currentLevel: nextLevel,
          status: 'ESCALATED',
          assignedOfficerId: officerId,
          currentDeadline: nextDeadline,
          escalatedAt: asOfDate,
          escalationCount: g.escalationCount + 1,
        },
      });

      if (claimed.count === 0) {
        return;
      }

      await tx.grievanceHistory.create({
        data: {
          grievanceId: g.id,
          actorId: null,
          action: 'ESCALATED',
          fromStatus: g.status,
          toStatus: 'ESCALATED',
          fromLevel: g.currentLevel,
          toLevel: nextLevel,
          comment: `SLA deadline missed; automatically escalated from ${g.currentLevel} to ${nextLevel}`,
          createdAt: asOfDate,
        },
      });

      if (officerId) {
        await queueNotification(tx, {
          userId: officerId,
          grievanceId: g.id,
          title: `Escalated Grievance Assigned: ${g.grievanceNumber}`,
          message: `Escalated from ${g.currentLevel} to ${nextLevel} due to missed SLA deadline.`,
          type: 'GRIEVANCE_ESCALATED',
          recipientEmail: officerEmail,
          dedupeKey: `escalate:${g.id}:${nextLevel}:officer:${officerId}`,
        });
      }

      await queueNotification(tx, {
        userId: g.submittedById,
        grievanceId: g.id,
        title: `Grievance Escalated: ${g.grievanceNumber}`,
        message: `Your grievance has been escalated to ${nextLevel} for priority review.`,
        type: 'GRIEVANCE_ESCALATED',
        recipientEmail: g.submittedBy?.email,
        dedupeKey: `escalate:${g.id}:${nextLevel}:contractor:${g.submittedById}`,
      });

      escalatedIds.push(g.id);
    });
  }

  return {
    escalatedCount: escalatedIds.length,
    escalatedIds,
    breachedCount: breachedIds.length,
    breachedIds,
  };
}

async function autoCloseExpiredResolutions(asOfDateArg) {
  const asOfDate = asOfDateArg || (await getEffectiveNow());
  const expired = await prisma.grievance.findMany({
    where: {
      status: 'RESOLVED',
      resolutionDeadline: { lt: asOfDate },
    },
    select: {
      id: true,
      grievanceNumber: true,
      currentLevel: true,
      submittedById: true,
      submittedBy: { select: { email: true } },
    },
  });

  const closedIds = [];

  for (const item of expired) {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.grievance.updateMany({
        where: { id: item.id, status: 'RESOLVED' },
        data: { status: 'CLOSED', closedAt: asOfDate },
      });

      if (updated.count > 0) {
        await tx.grievanceHistory.create({
          data: {
            grievanceId: item.id,
            actorId: null,
            action: 'AUTO_CLOSED',
            fromStatus: 'RESOLVED',
            toStatus: 'CLOSED',
            fromLevel: item.currentLevel,
            toLevel: item.currentLevel,
            comment: 'Automatically closed after 10 working days without contractor response',
            createdAt: asOfDate,
          },
        });

        await queueNotification(tx, {
          userId: item.submittedById,
          grievanceId: item.id,
          title: `Grievance Auto-Closed: ${item.grievanceNumber}`,
          message: 'Resolved grievance was automatically closed after 10 working days.',
          type: 'SYSTEM',
          recipientEmail: item.submittedBy?.email,
          dedupeKey: `autoclose:${item.id}`,
        });

        closedIds.push(item.id);
      }
    });
  }

  return { closedCount: closedIds.length, closedIds };
}

async function listInternalNotes(user, grievanceId) {
  if (user.role === 'CONTRACTOR') {
    throw new ForbiddenError('Contractors are not permitted to access internal notes');
  }

  const grievance = await prisma.grievance.findUnique({
    where: { id: grievanceId },
    select: { id: true, companyId: true, currentLevel: true, assignedOfficerId: true },
  });

  if (!grievance) {
    throw new NotFoundError('Grievance not found');
  }

  assertCanAccessGrievance(user, grievance);

  return prisma.internalNote.findMany({
    where: { grievanceId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      grievanceId: true,
      note: true,
      attachments: true,
      createdAt: true,
      updatedAt: true,
      author: {
        select: { id: true, fullName: true, role: true },
      },
    },
  });
}

async function addInternalNote(user, grievanceId, { note, attachments }) {
  if (user.role === 'CONTRACTOR') {
    throw new ForbiddenError('Contractors are not permitted to create internal notes');
  }

  const grievance = await prisma.grievance.findUnique({
    where: { id: grievanceId },
    select: { id: true, companyId: true, currentLevel: true, assignedOfficerId: true },
  });

  if (!grievance) {
    throw new NotFoundError('Grievance not found');
  }

  assertCanAccessGrievance(user, grievance);

  return prisma.internalNote.create({
    data: {
      grievanceId,
      authorId: user.id,
      note,
      attachments: attachments || [],
    },
    select: {
      id: true,
      grievanceId: true,
      note: true,
      attachments: true,
      createdAt: true,
      updatedAt: true,
      author: {
        select: { id: true, fullName: true, role: true },
      },
    },
  });
}

function normalizeTokens(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
}

function isSubjectSimilar(a, b) {
  const s1 = String(a || '').trim().toLowerCase();
  const s2 = String(b || '').trim().toLowerCase();
  if (!s1 || !s2) return false;
  if (s1.includes(s2) || s2.includes(s1)) return true;

  const t1 = normalizeTokens(s1);
  const t2 = normalizeTokens(s2);
  if (t1.size === 0 || t2.size === 0) return false;

  let overlap = 0;
  for (const token of t1) {
    if (t2.has(token)) overlap += 1;
  }
  const union = new Set([...t1, ...t2]).size;
  return overlap / union >= 0.4;
}

async function checkDuplicateGrievances(user, { packageId, category, subject }) {
  if (user.role !== 'CONTRACTOR' || !user.companyId) {
    throw new ForbiddenError('Only contractor accounts can check duplicate grievances');
  }

  const now = await getEffectiveNow();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const candidates = await prisma.grievance.findMany({
    where: {
      companyId: user.companyId,
      packageId,
      category,
      submittedAt: { gte: thirtyDaysAgo },
    },
    orderBy: { submittedAt: 'desc' },
    select: {
      id: true,
      grievanceNumber: true,
      subject: true,
      status: true,
      submittedAt: true,
    },
  });

  const duplicates = candidates.filter((c) => isSubjectSimilar(subject, c.subject));
  return { duplicates };
}

async function getDashboardAnalytics(user) {
  const now = await getEffectiveNow();
  const scopeWhere = buildScopeWhere(user);

  const [grievances, holidays] = await Promise.all([
    prisma.grievance.findMany({
      where: scopeWhere,
      select: {
        id: true,
        category: true,
        currentLevel: true,
        status: true,
        submittedAt: true,
        resolvedAt: true,
        assignedOfficerId: true,
        assignedOfficer: {
          select: { id: true, fullName: true, role: true },
        },
      },
    }),
    prisma.holiday.findMany({ select: { date: true } }),
  ]);

  const holidayIsoSet = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const closedStatuses = new Set(['RESOLVED', 'CLOSED', 'REJECTED']);

  const openByLevel = { LEVEL_1: 0, LEVEL_2: 0, LEVEL_3: 0 };
  const openByCategory = {};
  const ageingBuckets = { '0_7': 0, '8_15': 0, '16_30': 0, OVER_30: 0 };
  const officerStatsMap = new Map();

  let totalOpen = 0;
  let totalBreached = 0;
  let totalResolvedOrClosed = 0;
  let resolutionDaysSum = 0;
  let resolutionDaysCount = 0;

  for (const g of grievances) {
    const isOpen = !closedStatuses.has(g.status);
    if (isOpen) {
      totalOpen += 1;
      openByLevel[g.currentLevel] = (openByLevel[g.currentLevel] || 0) + 1;
      openByCategory[g.category] = (openByCategory[g.category] || 0) + 1;

      const ageDays = countIndianWorkingDaysBetween(g.submittedAt, now, holidayIsoSet);
      if (ageDays <= 7) ageingBuckets['0_7'] += 1;
      else if (ageDays <= 15) ageingBuckets['8_15'] += 1;
      else if (ageDays <= 30) ageingBuckets['16_30'] += 1;
      else ageingBuckets.OVER_30 += 1;
    } else {
      totalResolvedOrClosed += 1;
    }

    if (g.status === 'BREACHED') {
      totalBreached += 1;
    }

    if (g.resolvedAt) {
      const resDays = countIndianWorkingDaysBetween(g.submittedAt, g.resolvedAt, holidayIsoSet);
      resolutionDaysSum += resDays;
      resolutionDaysCount += 1;
    }

    if (g.assignedOfficer) {
      const existing = officerStatsMap.get(g.assignedOfficer.id) || {
        officerId: g.assignedOfficer.id,
        fullName: g.assignedOfficer.fullName,
        role: g.assignedOfficer.role,
        totalAssigned: 0,
        breachedCount: 0,
      };
      existing.totalAssigned += 1;
      if (g.status === 'BREACHED') {
        existing.breachedCount += 1;
      }
      officerStatsMap.set(g.assignedOfficer.id, existing);
    }
  }

  const breachRateByOfficer = Array.from(officerStatsMap.values()).map((o) => ({
    ...o,
    breachRatePercent:
      o.totalAssigned > 0 ? Math.round((o.breachedCount / o.totalAssigned) * 1000) / 10 : 0,
  }));

  const averageResolutionWorkingDays =
    resolutionDaysCount > 0
      ? Math.round((resolutionDaysSum / resolutionDaysCount) * 10) / 10
      : 0;

  return {
    effectiveNow: now.toISOString(),
    summary: {
      totalGrievances: grievances.length,
      totalOpen,
      totalBreached,
      totalResolvedOrClosed,
      averageResolutionWorkingDays,
    },
    openByLevel,
    openByCategory,
    ageingBuckets,
    breachRateByOfficer,
  };
}

module.exports = {
  createGrievance,
  listGrievances,
  getGrievanceById,
  acknowledgeGrievance,
  startReview,
  requestInfo,
  respondToInfo,
  addPublicResponse,
  resolveGrievance,
  acceptResolution,
  disputeResolution,
  checkAcknowledgementSlaBreaches,
  escalateOverdueGrievances,
  autoCloseExpiredResolutions,
  listInternalNotes,
  addInternalNote,
  checkDuplicateGrievances,
  getDashboardAnalytics,
};
