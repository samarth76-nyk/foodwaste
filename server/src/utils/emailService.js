import nodemailer from 'nodemailer';

/**
 * AgriCycle Email Service
 * Handles transactional email notifications (Welcome on Sign-Up, Exchange alerts, etc.)
 */

/**
 * Check if real SMTP credentials are configured
 */
export const isEmailConfigured = () => {
  const user = (process.env.EMAIL_USER || '').trim();
  const pass = (process.env.EMAIL_PASS || '').trim();
  const placeholders = ['your_email@gmail.com', 'your_gmail_app_password', 'your_password', ''];
  return Boolean(user && pass && !placeholders.includes(user) && !placeholders.includes(pass));
};

/**
 * Create reusable Nodemailer transporter
 */
const createTransporter = () => {
  const host = process.env.EMAIL_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.EMAIL_PORT || '587', 10);
  const secure = port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
    tls: {
      rejectUnauthorized: false, // Prevents self-signed cert blocks in local/dev
    },
  });
};

/**
 * Generate responsive HTML template for AgriCycle Welcome Email
 */
const getWelcomeEmailHtml = ({ name, email, role, organization }) => {
  const roleName = role === 'utilizer' ? 'Agro-Industry / Utilizer' : 'Farmer / Waste Generator';
  const roleTip =
    role === 'utilizer'
      ? 'Browse regional agricultural waste listings, request proximity-matched bulk orders, and calculate your circular environmental savings.'
      : 'Create listings for your crop residue (paddy straw, coconut husk, bagasse), get instant AI quality grading, and connect with nearby verified buyers.';

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to AgriCycle</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
      color: #24331e;
      background-color: #f7f9f4;
      margin: 0;
      padding: 0;
    }
    .wrapper {
      max-width: 600px;
      margin: 24px auto;
      background: #ffffff;
      border: 1px solid #dbe6d1;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 4px 14px rgba(46, 74, 30, 0.08);
    }
    .header {
      background: linear-gradient(135deg, #1b3d17 0%, #2f6a27 100%);
      color: #ffffff;
      padding: 32px 28px;
      text-align: center;
    }
    .header h1 {
      margin: 0 0 6px 0;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.5px;
    }
    .header p {
      margin: 0;
      font-size: 14px;
      color: #c9e8be;
    }
    .content {
      padding: 32px 28px;
    }
    .greeting {
      font-size: 18px;
      font-weight: 600;
      color: #1b3d17;
      margin-bottom: 16px;
    }
    .badge-box {
      background: #f1f7eb;
      border: 1px solid #c9e1bd;
      border-radius: 8px;
      padding: 16px 20px;
      margin: 20px 0;
    }
    .badge-box h4 {
      margin: 0 0 8px 0;
      color: #24581e;
      font-size: 15px;
    }
    .badge-box p {
      margin: 0;
      font-size: 13.5px;
      color: #3b5033;
    }
    .action-btn {
      display: inline-block;
      background: #2e6b26;
      color: #ffffff !important;
      text-decoration: none;
      font-weight: 600;
      font-size: 15px;
      padding: 12px 24px;
      border-radius: 8px;
      margin: 20px 0;
      box-shadow: 0 2px 6px rgba(46, 107, 38, 0.25);
    }
    .feature-list {
      margin: 20px 0;
      padding: 0 0 0 20px;
    }
    .feature-list li {
      margin-bottom: 10px;
      font-size: 14px;
    }
    .footer {
      background: #f9fbf7;
      border-top: 1px solid #e5ecd9;
      padding: 20px 28px;
      text-align: center;
      font-size: 12px;
      color: #7a8d72;
    }
    .footer a {
      color: #2e6b26;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>🌾 AgriCycle Exchange</h1>
      <p>Turning Agricultural Waste into Valuable Resources</p>
    </div>
    <div class="content">
      <div class="greeting">Welcome, ${name || 'Farmer Partner'}! 🎉</div>
      <p>Thank you for creating an account on <strong>AgriCycle</strong>. Your registration was successful, and your profile is now ready to use.</p>
      
      <div class="badge-box">
        <h4>👤 Account Profile:</h4>
        <p><strong>Registered Email:</strong> ${email}</p>
        <p><strong>Platform Role:</strong> ${roleName}</p>
        ${organization ? `<p><strong>Organization / Farm:</strong> ${organization}</p>` : ''}
        <p style="margin-top: 8px; font-style: italic;">${roleTip}</p>
      </div>

      <p><strong>What you can do next:</strong></p>
      <ul class="feature-list">
        <li><strong>🌾 List Agricultural Residues:</strong> Add paddy straw, sugarcane bagasse, or coconut husks for exchange.</li>
        <li><strong>🔍 Instant AI Quality Grading:</strong> Upload photos to receive automated Grade A/B/C ratings.</li>
        <li><strong>📍 Proximity Matching:</strong> Find nearby partners within 10–50 km to minimize transportation costs.</li>
        <li><strong>🤖 AgriBot AI Assistant:</strong> Ask questions about valorization, market prices, or zero-burning methods anytime.</li>
      </ul>

      <center>
        <a href="http://localhost:5000/home.html" class="action-btn">Launch AgriCycle Dashboard →</a>
      </center>
    </div>
    <div class="footer">
      <p>© 2026 AgriCycle Circular Bio-Economy Platform. All rights reserved.</p>
      <p>Canara Engineering College (CEC/CSE/2026-27/ P-44)</p>
      <p>This welcome email was sent to <a href="mailto:${email}">${email}</a> upon initial sign-up.</p>
    </div>
  </div>
</body>
</html>
  `;
};

/**
 * Send Welcome Email to a newly registered user
 * @param {Object} user User data containing name, email, role, organization
 * @returns {Promise<Object>} Status of the email dispatch
 */
export const sendWelcomeEmail = async (user) => {
  if (!user || !user.email) {
    console.warn('[Email Service] Cannot send welcome email: user or email missing');
    return { success: false, reason: 'missing_email' };
  }

  // If email is simulated phone handle (e.g. 9876543210@agricycle.in without real inbox)
  const isSyntheticPhoneEmail = user.email.endsWith('@agricycle.in') && !user.phone;

  const mailOptions = {
    from: process.env.EMAIL_FROM || `"AgriCycle Exchange" <${process.env.EMAIL_USER || 'no-reply@agricycle.in'}>`,
    to: user.email,
    subject: '🌾 Welcome to AgriCycle – Your Account is Active!',
    text: `Hello ${user.name},\n\nWelcome to AgriCycle! Turning Agricultural Waste into Worth.\n\nYour account has been registered as ${user.role}.\nYou can now log in and monetize crop residues or browse listings near you.\n\nDashboard: http://localhost:5000/home.html\n\nBest regards,\nThe AgriCycle Team`,
    html: getWelcomeEmailHtml(user),
  };

  if (!isEmailConfigured()) {
    console.log(`\n================================================================`);
    console.log(`[Email Service] 📧 Welcome email generated for: ${user.email}`);
    console.log(`[Email Service] Recipient: ${user.name} (${user.role})`);
    console.log(`[Email Service] Subject: ${mailOptions.subject}`);
    console.log(`[Email Service] ℹ️ Note: Real SMTP credentials (EMAIL_USER / EMAIL_PASS) are not yet configured in server/.env.`);
    console.log(`[Email Service] As soon as you add your Gmail and App Password, emails will be delivered directly to the user's inbox!`);
    console.log(`================================================================\n`);
    return {
      success: true,
      delivered: false,
      simulated: true,
      message: 'Email prepared (SMTP pending configuration in .env)',
    };
  }

  try {
    const transporter = createTransporter();
    const info = await transporter.sendMail(mailOptions);
    console.log(`[Email Service] ✅ Welcome email delivered successfully to ${user.email} (MessageId: ${info.messageId})`);
    return {
      success: true,
      delivered: true,
      messageId: info.messageId,
    };
  } catch (error) {
    console.error(`[Email Service] ⚠️ Failed to deliver email to ${user.email}:`, error.message);
    // We return success: false for delivery, but do NOT throw so registration flow is never blocked
    return {
      success: false,
      delivered: false,
      error: error.message,
    };
  }
};
