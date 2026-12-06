const express = require('express');
const { z } = require('zod');
const adminController = require('../controllers/adminController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const { validate } = require('../middleware/validate');

const router = express.Router();

const ROLES = ['CONTRACTOR', 'LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'];
const LEVELS = ['LEVEL_1', 'LEVEL_2', 'LEVEL_3'];
const CATEGORIES = [
  'PAYMENT_DELAY',
  'RFI_INSPECTION_DELAY',
  'DRAWING_APPROVAL_DELAY',
  'LAND_SITE_HINDRANCE',
  'UTILITY_SHIFTING',
  'EXTENSION_OF_TIME',
  'OTHER',
];

const idParamSchema = z.object({ id: z.string().uuid('Invalid resource ID') });

const createUserSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(ROLES),
  companyId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(ROLES).optional(),
  companyId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).optional(),
});

const createPackageSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  companyIds: z.array(z.string().uuid()).optional(),
});

const updatePackageSchema = z.object({
  name: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  companyIds: z.array(z.string().uuid()).optional(),
});

const createHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).nullable().optional(),
});

const updateHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(300).nullable().optional(),
});

const createRoutingRuleSchema = z.object({
  name: z.string().trim().min(3).max(140),
  packageId: z.string().uuid().nullable().optional(),
  category: z.enum(CATEGORIES).nullable().optional(),
  level: z.enum(LEVELS),
  targetOfficerId: z.string().uuid(),
  slaWorkingDays: z.coerce.number().int().min(1).max(60),
  priority: z.coerce.number().int().min(1).max(1000).optional(),
  isActive: z.boolean().optional(),
});

const updateRoutingRuleSchema = z.object({
  name: z.string().trim().min(3).max(140).optional(),
  packageId: z.string().uuid().nullable().optional(),
  category: z.enum(CATEGORIES).nullable().optional(),
  level: z.enum(LEVELS).optional(),
  targetOfficerId: z.string().uuid().optional(),
  slaWorkingDays: z.coerce.number().int().min(1).max(60).optional(),
  priority: z.coerce.number().int().min(1).max(1000).optional(),
  isActive: z.boolean().optional(),
});

const testClockSchema = z.object({
  effectiveNow: z.string().min(1, 'effectiveNow ISO date/time is required'),
});

router.use(authenticate);
router.use(authorize('ADMIN'));

router.get('/companies', adminController.listCompanies);

router.get('/users', adminController.listUsers);
router.post('/users', validate(createUserSchema), adminController.createUser);
router.patch('/users/:id', validate(idParamSchema, 'params'), validate(updateUserSchema), adminController.updateUser);

router.get('/packages', adminController.listPackages);
router.post('/packages', validate(createPackageSchema), adminController.createPackage);
router.patch('/packages/:id', validate(idParamSchema, 'params'), validate(updatePackageSchema), adminController.updatePackage);

router.get('/holidays', adminController.listHolidays);
router.post('/holidays', validate(createHolidaySchema), adminController.createHoliday);
router.patch('/holidays/:id', validate(idParamSchema, 'params'), validate(updateHolidaySchema), adminController.updateHoliday);
router.delete('/holidays/:id', validate(idParamSchema, 'params'), adminController.deleteHoliday);

router.get('/routing-rules', adminController.listRoutingRules);
router.post('/routing-rules', validate(createRoutingRuleSchema), adminController.createRoutingRule);
router.patch('/routing-rules/:id', validate(idParamSchema, 'params'), validate(updateRoutingRuleSchema), adminController.updateRoutingRule);

router.get('/scheduler/status', adminController.getSchedulerStatus);
router.post('/scheduler/run', adminController.triggerSchedulerRun);

router.get('/test-clock', adminController.getTestClock);
router.post('/test-clock', validate(testClockSchema), adminController.setTestClock);
router.post('/test-clock/reset', adminController.resetTestClock);

module.exports = router;
