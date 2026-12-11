import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Only admins have a password now. Students sign in with their email plus
    // the exam passcode, so their password stays empty (older student
    // accounts that already have one are left untouched).
    password: {
      type: String,
      required: function () {
        return this.role === 'admin';
      }
    },
    role: { type: String, enum: ['student', 'admin'], required: true },
    isApproved: { type: Boolean, default: false },

    // Student details collected at registration
    rollNumber: { type: String, trim: true, uppercase: true },
    branch: { type: String, trim: true },
    batch: { type: String, trim: true },

    resetPasswordCode: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
    resetPasswordAttempts: { type: Number, default: 0, select: false }
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
