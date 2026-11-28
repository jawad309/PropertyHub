 
const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const User = require("../models/User");
const sendResetEmail = require("../sendResetEmail");
 
// ========================================
// REGISTER
// POST /api/auth/register
// ========================================
router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
 
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: "Name, email and password are required.",
      });
    }
 
    if (name.trim().length < 2 || name.trim().length > 50) {
      return res.status(400).json({
        message: "Name must be between 2 and 50 characters.",
      });
    }
 
    if (password.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters.",
      });
    }
 
    const normalizedEmail = email.trim().toLowerCase();
 
    const existingUser = await User.findOne({
      email: normalizedEmail,
    });
 
    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered. Please login.",
      });
    }
 
    // Hash the password before saving it.
    const hashedPassword = await bcrypt.hash(password, 10);
 
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });
 
    return res.status(201).json({
      message: "Account created successfully. Please login.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Register route error:", error);
 
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Email already registered. Please login.",
      });
    }
 
    return res.status(500).json({
      message: "Registration failed due to a server error.",
    });
  }
});
 
// ========================================
// LOGIN
// POST /api/auth/login
// ========================================
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
 
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }
 
    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is missing on the server.");
 
      return res.status(500).json({
        message: "Server authentication configuration error.",
      });
    }
 
    const normalizedEmail = email.trim().toLowerCase();
 
    const user = await User.findOne({
      email: normalizedEmail,
    });
 
    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }
 
    if (typeof user.password !== "string") {
      console.error("User password hash is missing or invalid.");
 
      return res.status(500).json({
        message: "Unable to verify account credentials.",
      });
    }
 
    // Verify the entered password against the saved hash.
    const passwordMatch = await bcrypt.compare(
      password,
      user.password
    );
 
    if (!passwordMatch) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }
 
    const token = jwt.sign(
      { userId: user._id.toString() },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );
 
    return res.status(200).json({
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login route error:", error);
 
    return res.status(500).json({
      message: "Login failed due to a server error.",
    });
  }
});
 
// ========================================
// FORGOT PASSWORD
// POST /api/auth/forgot-password
// ========================================
const RESET_MINUTES = 30;
const RESET_REPLY =
  "If an account exists for this email, a reset link has been sent. Please check your inbox and spam folder.";
 
const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");
 
router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body || {};
 
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        message: "Please enter your email address.",
      });
    }
 
    const { EMAIL_USER, EMAIL_PASS, FRONTEND_URL } = process.env;
 
    if (!EMAIL_USER || !EMAIL_PASS || !FRONTEND_URL) {
      console.error("EMAIL_USER, EMAIL_PASS or FRONTEND_URL is missing.");
 
      return res.status(503).json({
        message: "Password reset email is not configured yet.",
      });
    }
 
    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    });
 
    // Ek minute mein dobara email nahi bhejte.
    const recentlySent =
      user?.resetTokenExpires &&
      user.resetTokenExpires.getTime() >
        Date.now() + (RESET_MINUTES - 1) * 60 * 1000;
 
    if (user && !recentlySent) {
      const token = crypto.randomBytes(32).toString("hex");
 
      await User.updateOne(
        { _id: user._id },
        {
          resetTokenHash: hashToken(token),
          resetTokenExpires: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
        }
      );
 
      const link = `${FRONTEND_URL.replace(/\/+$/, "")}/reset-password?token=${token}`;
 
      try {
        await sendResetEmail(user.email, link, RESET_MINUTES);
      } catch (mailError) {
        console.error("Reset email failed:", mailError.message);
 
        await User.updateOne(
          { _id: user._id },
          { $unset: { resetTokenHash: 1, resetTokenExpires: 1 } }
        );
      }
    }
 
    // Avoid revealing whether an account exists.
    return res.status(200).json({ message: RESET_REPLY });
  } catch (error) {
    console.error("Forgot password route error:", error);
 
    return res.status(500).json({
      message: "Unable to process your request right now.",
    });
  }
});
 
// ========================================
// RESET PASSWORD
// POST /api/auth/reset-password
// ========================================
router.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body || {};
 
    if (typeof token !== "string" || !token || typeof password !== "string") {
      return res.status(400).json({
        message: "Reset token and new password are required.",
      });
    }
 
    if (password.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters.",
      });
    }
 
    const hashedPassword = await bcrypt.hash(password, 10);
 
    // Link sirf ek dafa istemal ho sakta hai.
    const user = await User.findOneAndUpdate(
      {
        resetTokenHash: hashToken(token),
        resetTokenExpires: { $gt: new Date() },
      },
      {
        $set: { password: hashedPassword },
        $unset: { resetTokenHash: 1, resetTokenExpires: 1 },
      }
    );
 
    if (!user) {
      return res.status(400).json({
        message: "This reset link is invalid or has expired.",
      });
    }
 
    return res.status(200).json({
      message: "Password updated successfully. You can now log in.",
    });
  } catch (error) {
    console.error("Reset password route error:", error);
 
    return res.status(500).json({
      message: "Unable to reset your password right now.",
    });
  }
});
 
module.exports = router;
 
