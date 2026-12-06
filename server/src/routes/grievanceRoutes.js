const express = require('express');
const { z } = require('zod');
const grievanceController = require('../controllers/grievanceController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const { enforceCompanyIsolation } = require('../middleware/companyIsolation');
const { validate } = require('../middleware/validate');

const router = express.Router();

const CATEGORY_VALUES = [
  'PAYMENT_DELAY',
  'RFI_INSPECTION_DELAY',
  'DRAWING_APPROVAL_DELAY',
  'LAND_SITE_HINDRANCE',
  'UTILITY_SHIFTING',
  'EXTENSION_OF_TIME',
  'OTHER',
];

const STATUS_VALUES = [
  'SUBMITTED',
  'ACKNOWLEDGED',
  'UNDER_REVIEW',
  'AWAITING_CONTRACTOR',
  'IN_PROGRESS',
  'PAUSED',
  'ESCALATED',
  'RESOLVED',
  'REOPENED',
  'BREACHED',
  'CLOSED',
  'REJECTED',
];

const idParamSchema = z.object({
  id: z.string().uuid('Invalid grievance ID'),
});

const createGrievanceSchema = z.object({
  packageId: z.string().uuid('Valid packageId is required'),
  category: z.enum(CATEGORY_VALUES, {
    errorMap: () => ({ message: 'Invalid grievance category' }),
  }),
  subject: z.string().trim().min(5, 'Subject must be at least 5 characters').max(200),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(5000),
  amount: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number().nonnegative('Amount must be zero or positive').optional()
  ),
  relatedReference: z.string().trim().max(120).optional(),
  attachments: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        url: z.string().trim().min(1),
        mimeType: z.string().optional(),
        sizeBytes: z.number().nonnegative().optional(),
      })
    )
    .max(10)
    .optional(),
  linkedGrievanceId: z.string().uuid('Invalid linkedGrievanceId').optional(),
});

const listGrievancesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().optional(),
  status: z.enum(STATUS_VALUES).optional(),
  category: z.enum(CATEGORY_VALUES).optional(),
  packageId: z.string().uuid().optional(),
  deadlineBefore: z.string().optional(),
  deadlineAfter: z.string().optional(),
});

const optionalCommentSchema = z.object({
  comment: z.string().trim().max(2000).optional(),
});

const messageSchema = z.object({
  message: z.string().trim().min(3, 'Message must be at least 3 characters').max(3000),
});

const resolveSchema = z.object({
  resolutionSummary: z
    .string()
    .trim()
    .min(10, 'Resolution summary must be at least 10 characters')
    .max(5000),
});

const disputeSchema = z.object({
  reason: z.string().trim().min(5, 'Dispute reason must be at least 5 characters').max(3000),
});

const internalNoteSchema = z.object({
  note: z.string().trim().min(2, 'Internal note cannot be empty').max(4000),
  attachments: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        url: z.string().trim().min(1),
      })
    )
    .max(10)
    .optional(),
});

const duplicateCheckSchema = z.object({
  packageId: z.string().uuid('Valid packageId is required'),
  category: z.enum(CATEGORY_VALUES),
  subject: z.string().trim().min(3),
});

router.use(authenticate);
router.use(enforceCompanyIsolation);

// Analytics & Duplicate Detection (must be before /:id)
router.get('/analytics', grievanceController.getAnalytics);
router.post(
  '/check-duplicates',
  authorize('CONTRACTOR'),
  validate(duplicateCheckSchema),
  grievanceController.checkDuplicates
);

// Auto-close endpoint for Admin / scheduled job
router.post('/auto-close', authorize('ADMIN'), grievanceController.autoCloseExpired);

// Core CRUD & Listing
router.post(
  '/',
  authorize('CONTRACTOR'),
  validate(createGrievanceSchema),
  grievanceController.createGrievance
);
router.get(
  '/',
  validate(listGrievancesQuerySchema, 'query'),
  grievanceController.listGrievances
);
router.get(
  '/:id',
  validate(idParamSchema, 'params'),
  grievanceController.getGrievanceById
);

// Workflow transitions
router.post(
  '/:id/acknowledge',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  validate(optionalCommentSchema),
  grievanceController.acknowledgeGrievance
);
router.post(
  '/:id/start-review',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  validate(optionalCommentSchema),
  grievanceController.startReview
);
router.post(
  '/:id/request-info',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  validate(messageSchema),
  grievanceController.requestInfo
);
router.post(
  '/:id/respond-info',
  authorize('CONTRACTOR'),
  validate(idParamSchema, 'params'),
  validate(messageSchema),
  grievanceController.respondToInfo
);
router.post(
  '/:id/responses',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  validate(messageSchema),
  grievanceController.addPublicResponse
);
router.post(
  '/:id/resolve',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  validate(resolveSchema),
  grievanceController.resolveGrievance
);
router.post(
  '/:id/accept',
  authorize('CONTRACTOR'),
  validate(idParamSchema, 'params'),
  validate(optionalCommentSchema),
  grievanceController.acceptResolution
);
router.post(
  '/:id/dispute',
  authorize('CONTRACTOR'),
  validate(idParamSchema, 'params'),
  validate(disputeSchema),
  grievanceController.disputeResolution
);

// Internal notes (strictly forbidden for CONTRACTOR)
router.get(
  '/:id/internal-notes',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  grievanceController.listInternalNotes
);
router.post(
  '/:id/internal-notes',
  authorize('LEVEL_1_OFFICER', 'LEVEL_2_OFFICER', 'LEVEL_3_OFFICER', 'ADMIN'),
  validate(idParamSchema, 'params'),
  validate(internalNoteSchema),
  grievanceController.addInternalNote
);

module.exports = router;
