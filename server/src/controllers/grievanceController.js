const grievanceService = require('../services/grievanceService');
const { sendSuccess } = require('../utils/apiResponse');

async function createGrievance(req, res, next) {
  try {
    const grievance = await grievanceService.createGrievance(req.user, req.body);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Grievance submitted successfully',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function listGrievances(req, res, next) {
  try {
    const result = await grievanceService.listGrievances(req.user, req.query);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Grievances retrieved',
      data: { grievances: result.items },
      meta: { pagination: result.pagination },
    });
  } catch (err) {
    return next(err);
  }
}

async function getGrievanceById(req, res, next) {
  try {
    const grievance = await grievanceService.getGrievanceById(req.user, req.params.id);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Grievance details retrieved',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function acknowledgeGrievance(req, res, next) {
  try {
    const grievance = await grievanceService.acknowledgeGrievance(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Grievance acknowledged',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function startReview(req, res, next) {
  try {
    const grievance = await grievanceService.startReview(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Grievance review started',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function requestInfo(req, res, next) {
  try {
    const grievance = await grievanceService.requestInfo(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Additional information requested from contractor',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function respondToInfo(req, res, next) {
  try {
    const grievance = await grievanceService.respondToInfo(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Response submitted successfully',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function addPublicResponse(req, res, next) {
  try {
    const grievance = await grievanceService.addPublicResponse(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Public response added',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function resolveGrievance(req, res, next) {
  try {
    const grievance = await grievanceService.resolveGrievance(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Grievance resolved',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function acceptResolution(req, res, next) {
  try {
    const grievance = await grievanceService.acceptResolution(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Resolution accepted and grievance closed',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function disputeResolution(req, res, next) {
  try {
    const grievance = await grievanceService.disputeResolution(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Resolution disputed and grievance reopened',
      data: { grievance },
    });
  } catch (err) {
    return next(err);
  }
}

async function autoCloseExpired(_req, res, next) {
  try {
    const result = await grievanceService.autoCloseExpiredResolutions();
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Expired resolved grievances processed',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function listInternalNotes(req, res, next) {
  try {
    const notes = await grievanceService.listInternalNotes(req.user, req.params.id);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Internal notes retrieved',
      data: { internalNotes: notes },
    });
  } catch (err) {
    return next(err);
  }
}

async function addInternalNote(req, res, next) {
  try {
    const internalNote = await grievanceService.addInternalNote(req.user, req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Internal note added',
      data: { internalNote },
    });
  } catch (err) {
    return next(err);
  }
}

async function checkDuplicates(req, res, next) {
  try {
    const result = await grievanceService.checkDuplicateGrievances(req.user, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Duplicate check completed',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const analytics = await grievanceService.getDashboardAnalytics(req.user);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Dashboard analytics retrieved',
      data: { analytics },
    });
  } catch (err) {
    return next(err);
  }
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
  autoCloseExpired,
  listInternalNotes,
  addInternalNote,
  checkDuplicates,
  getAnalytics,
};
