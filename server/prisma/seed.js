const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const DEFAULT_PASSWORD = 'Password123!';

async function main() {
  console.log('Seeding GrievanceHub database (Indian Road Construction Projects, IST)...');

  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  // 1. Companies (2 Indian contractor companies)
  const bharatInfra = await prisma.company.upsert({
    where: { code: 'BHARAT-INFRA-01' },
    update: {},
    create: {
      code: 'BHARAT-INFRA-01',
      name: 'Bharat Highway & Infra Pvt. Ltd.',
      contactEmail: 'contact@bharatinfra.in',
      contactPhone: '+91-124-4001122',
      address: 'Plot 42, Udyog Vihar Phase IV, Gurugram, Haryana 122015',
    },
  });

  const deccanRoads = await prisma.company.upsert({
    where: { code: 'DECCAN-ROADS-02' },
    update: {},
    create: {
      code: 'DECCAN-ROADS-02',
      name: 'Deccan Roadways & EPC Ltd.',
      contactEmail: 'support@deccanroads.in',
      contactPhone: '+91-20-25604488',
      address: '18 Baner Road, Balewadi, Pune, Maharashtra 411045',
    },
  });

  // 2. Packages (2 Indian road construction packages)
  const nh44Package = await prisma.package.upsert({
    where: { code: 'PKG-NH44-01' },
    update: {},
    create: {
      code: 'PKG-NH44-01',
      name: 'NH-44 Four-Laning & Flyover Package',
      description: 'Four-laning, grade separators, and ROB works along NH-44 corridor',
    },
  });

  const expresswayPackage = await prisma.package.upsert({
    where: { code: 'PKG-EXPR-02' },
    update: {},
    create: {
      code: 'PKG-EXPR-02',
      name: 'Delhi-Mumbai Expressway Spur & Toll Plaza',
      description: 'Rigid pavement expressway stretch, culverts, and electronic toll plaza works',
    },
  });

  // 3. Users (every role represented with Indian names)
  const users = [
    {
      email: 'contractor1@bharatinfra.in',
      fullName: 'Rajesh Sharma (Bharat Infra)',
      role: 'CONTRACTOR',
      companyId: bharatInfra.id,
    },
    {
      email: 'contractor2@deccanroads.in',
      fullName: 'Ananya Deshmukh (Deccan Roads)',
      role: 'CONTRACTOR',
      companyId: deccanRoads.id,
    },
    {
      email: 'officer.l1@grievancehub.in',
      fullName: 'Suresh Kulkarni (Level 1 Officer)',
      role: 'LEVEL_1_OFFICER',
      companyId: null,
    },
    {
      email: 'officer.l2@grievancehub.in',
      fullName: 'Meenakshi Iyer (Level 2 Officer)',
      role: 'LEVEL_2_OFFICER',
      companyId: null,
    },
    {
      email: 'officer.l3@grievancehub.in',
      fullName: 'Vikramaditya Singh (Level 3 Officer)',
      role: 'LEVEL_3_OFFICER',
      companyId: null,
    },
    {
      email: 'admin@grievancehub.in',
      fullName: 'Arvind Nair (System Admin)',
      role: 'ADMIN',
      companyId: null,
    },
  ];

  const createdUsers = {};
  for (const userData of users) {
    const user = await prisma.user.upsert({
      where: { email: userData.email },
      update: {
        fullName: userData.fullName,
        role: userData.role,
        companyId: userData.companyId,
        isActive: true,
      },
      create: {
        email: userData.email,
        passwordHash,
        fullName: userData.fullName,
        role: userData.role,
        companyId: userData.companyId,
      },
    });
    createdUsers[userData.email] = user;
  }

  // 4. Routing Rules (idempotent upsert by unique rule name)
  const l1Officer = createdUsers['officer.l1@grievancehub.in'];
  const l2Officer = createdUsers['officer.l2@grievancehub.in'];
  const l3Officer = createdUsers['officer.l3@grievancehub.in'];

  const routingRules = [
    {
      name: 'NH-44 Package - Level 1 Default',
      packageId: nh44Package.id,
      category: null,
      level: 'LEVEL_1',
      targetOfficerId: l1Officer.id,
      slaWorkingDays: 7,
      priority: 10,
    },
    {
      name: 'Expressway Package - Payment Delay L1',
      packageId: expresswayPackage.id,
      category: 'PAYMENT_DELAY',
      level: 'LEVEL_1',
      targetOfficerId: l1Officer.id,
      slaWorkingDays: 7,
      priority: 5,
    },
    {
      name: 'Global Escalation - Level 2',
      packageId: null,
      category: null,
      level: 'LEVEL_2',
      targetOfficerId: l2Officer.id,
      slaWorkingDays: 5,
      priority: 50,
    },
    {
      name: 'Global Escalation - Level 3',
      packageId: null,
      category: null,
      level: 'LEVEL_3',
      targetOfficerId: l3Officer.id,
      slaWorkingDays: 5,
      priority: 100,
    },
  ];

  for (const rule of routingRules) {
    await prisma.routingRule.upsert({
      where: { name: rule.name },
      update: {},
      create: rule,
    });
  }

  // 5. Indian Public Holidays
  const holidays = [
    {
      date: new Date('2026-01-26T00:00:00.000Z'),
      name: 'Republic Day',
      description: 'National holiday (India)',
    },
    {
      date: new Date('2026-08-15T00:00:00.000Z'),
      name: 'Independence Day',
      description: 'National holiday (India)',
    },
    {
      date: new Date('2026-10-02T00:00:00.000Z'),
      name: 'Gandhi Jayanti',
      description: 'National holiday (India)',
    },
    {
      date: new Date('2026-12-25T00:00:00.000Z'),
      name: 'Christmas Day',
      description: 'Gazetted holiday (India)',
    },
  ];

  for (const holiday of holidays) {
    await prisma.holiday.upsert({
      where: { date: holiday.date },
      update: {},
      create: holiday,
    });
  }

  // 6. System Settings (IST & INR defaults)
  const settings = [
    {
      key: 'APP_TIMEZONE',
      value: 'Asia/Kolkata',
      description: 'Application business timezone (IST, UTC+05:30)',
    },
    {
      key: 'CURRENCY_CODE',
      value: 'INR',
      description: 'Default currency for grievance claim amounts (₹)',
    },
    {
      key: 'WORKING_DAY_RULE',
      value: 'INDIA_2ND_4TH_SAT_SUN',
      description: 'Sundays, 2nd & 4th Saturdays, and DB holidays are non-working days',
    },
    {
      key: 'AUTO_ESCALATION_ENABLED',
      value: 'true',
      description: 'Enable automatic escalation when SLA deadlines are missed',
    },
    {
      key: 'DEFAULT_SLA_WORKING_DAYS_L1',
      value: '7',
      description: 'Default working-day resolution SLA for Level 1 officers',
    },
    {
      key: 'DEFAULT_SLA_WORKING_DAYS_L1_ACK',
      value: '2',
      description: 'Default working-day acknowledgement SLA for Level 1 officers',
    },
    {
      key: 'DEFAULT_SLA_WORKING_DAYS_L2',
      value: '5',
      description: 'Default working-day SLA for Level 2 officers',
    },
    {
      key: 'DEFAULT_SLA_WORKING_DAYS_L3',
      value: '5',
      description: 'Default working-day SLA for Level 3 officers',
    },
  ];

  for (const setting of settings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: { value: setting.value, description: setting.description },
      create: setting,
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
