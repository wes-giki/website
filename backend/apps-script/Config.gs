/**
 * IKHTIRAH Registration – shared constants.
 * Sheet names and headers here are the single source of truth for the schema
 * (see docs/database-schema.md).
 */

var SHEETS = {
  REGISTRATIONS: 'Registrations',
  REGISTRATION_MODULES: 'RegistrationModules',
  AMBASSADORS: 'Ambassadors',
  MODULES: 'Modules',
  CATEGORIES: 'Categories',
  TRANSPORT: 'Transport',
  TIERS: 'AmbassadorTiers',
  SETTINGS: 'Settings',
  TEMPLATES: 'EmailTemplates',
  LOG: 'Log',
  EMAIL_LOG: 'EmailLog',
  SESSIONS: 'Sessions'
};

var HEADERS = {};
HEADERS[SHEETS.REGISTRATIONS] = [
  'RegistrationID', 'SubmittedAt', 'FullName', 'Email', 'WhatsApp', 'CNIC', 'City', 'Institute',
  'Modules', 'ModuleCount', 'StartupConceptCategory', 'StartupPrototypeCategory',
  'Accommodation', 'Transport', 'ModuleFees', 'TransportCharge', 'AccommodationCharge', 'Subtotal',
  'IsAmbassador', 'DiscountPercent', 'DiscountAmount', 'TotalPayable', 'AmbassadorCodeUsed',
  'ReceiptURL', 'ReceiptFileID', 'ReceiptUploadedAt', 'ResubmissionCount',
  'PaymentStatus', 'RejectionReason', 'RegistrationStatus', 'VerifiedBy', 'VerifiedAt', 'AdminNotes'
];
HEADERS[SHEETS.REGISTRATION_MODULES] = ['RegistrationID', 'ModuleID', 'ModuleName', 'Category', 'Fee'];
HEADERS[SHEETS.AMBASSADORS] = [
  'AmbassadorID', 'CreatedAt', 'FullName', 'Email', 'WhatsApp', 'CNIC', 'City', 'Institute',
  'AmbassadorCode', 'TotalReferrals', 'VerifiedReferrals', 'PendingReferrals',
  'CurrentDiscountPercent', 'ParticipantRegistrationID', 'Status'
];
HEADERS[SHEETS.MODULES] = ['ModuleID', 'Name', 'Description', 'Fee', 'RequiresCategory', 'Active', 'SortOrder'];
HEADERS[SHEETS.CATEGORIES] = ['Category', 'Active'];
HEADERS[SHEETS.TRANSPORT] = ['OptionID', 'Label', 'Charge', 'Active', 'SortOrder'];
HEADERS[SHEETS.TIERS] = ['MinVerifiedReferrals', 'DiscountPercent'];
HEADERS[SHEETS.SETTINGS] = ['Key', 'Value', 'Description'];
HEADERS[SHEETS.TEMPLATES] = ['TemplateKey', 'Subject', 'Body'];
HEADERS[SHEETS.LOG] = ['Timestamp', 'Actor', 'Action', 'RegistrationID', 'Field', 'OldValue', 'NewValue', 'Details'];
HEADERS[SHEETS.EMAIL_LOG] = ['Timestamp', 'To', 'TemplateKey', 'Subject', 'RegistrationID', 'Status', 'Error'];
HEADERS[SHEETS.SESSIONS] = ['SessionHash', 'Email', 'Name', 'Picture', 'CreatedAt', 'ExpiresAt', 'LastSeenAt', 'RevokedAt'];

var PAYMENT_STATUS = { PENDING: 'Pending', VERIFIED: 'Verified', REJECTED: 'Rejected' };
var REG_STATUS = {
  PENDING: 'Pending Payment Verification',
  CONFIRMED: 'Confirmed',
  REJECTED: 'Payment Rejected'
};

var STARTUP_CATEGORY_COLUMNS = {
  STARTUP_CONCEPT: 'StartupConceptCategory',
  STARTUP_PROTOTYPE: 'StartupPrototypeCategory'
};

var ALLOWED_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

var AMBASSADOR_CODE_PATTERN = /^[A-Za-z0-9]{4,20}$/;
