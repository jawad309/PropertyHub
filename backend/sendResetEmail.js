const nodemailer = require("nodemailer");

// Gmail se password reset email bhejna.
// EMAIL_PASS = Gmail "App Password" (aam password nahi)
const sendResetEmail = async (to, link, minutes) => {
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
    connectionTimeout: 8000,
  });

  await transporter.sendMail({
    from: `"PropertyHub" <${process.env.EMAIL_USER}>`,
    to,
    subject: "Reset your PropertyHub password",
    text: `Reset your password using this link (valid for ${minutes} minutes):\n\n${link}\n\nIf you did not request this, ignore this email.`,
  });
};

module.exports = sendResetEmail;
