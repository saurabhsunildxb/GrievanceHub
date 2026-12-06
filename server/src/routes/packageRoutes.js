const express = require('express');
const packageController = require('../controllers/packageController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.get('/', packageController.listPackages);

module.exports = router;
