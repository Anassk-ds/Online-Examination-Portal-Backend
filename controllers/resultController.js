import Result from '../models/Result.js';
import User from '../models/User.js';

export const getResults = async (req, res) => {
  try {
    const { email } = req.query;
    const filter = email ? { studentEmail: email.toLowerCase().trim() } : {};
    const results = await Result.find(filter).sort({ createdAt: -1 });
    return res.json(results.map(toClientResult));
  } catch (err) {
    console.error('getResults error:', err);
    return res.status(500).json({ message: 'Server error fetching results.' });
  }
};

// One student's results, each with their rank among everyone who took that exam.
export const getMyResults = async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) return res.status(400).json({ message: 'email is required.' });

    const results = await Result.find({ studentEmail: email.toLowerCase().trim() }).sort({ createdAt: -1 });

    const withRank = await Promise.all(
      results.map(async (r) => {
        const [better, participants] = await Promise.all([
          Result.countDocuments({ examId: r.examId, score: { $gt: r.score } }),
          Result.countDocuments({ examId: r.examId })
        ]);
        return { ...toClientResult(r), rank: better + 1, participants };
      })
    );
    return res.json(withRank);
  } catch (err) {
    console.error('getMyResults error:', err);
    return res.status(500).json({ message: 'Server error fetching your results.' });
  }
};

// Overall ranking across all exams. Students are ordered by their average
// percentage (total marks scored / total marks available); total score breaks ties.
export const getLeaderboard = async (_req, res) => {
  try {
    const grouped = await Result.aggregate([
      {
        $group: {
          _id: '$studentEmail',
          testsCompleted: { $sum: 1 },
          totalScore: { $sum: '$score' },
          totalMarks: { $sum: { $ifNull: ['$totalMarks', '$totalQuestions'] } }
        }
      }
    ]);

    const users = await User.find({ email: { $in: grouped.map((g) => g._id) } }).select('name email rollNumber branch batch');
    const byEmail = new Map(users.map((u) => [u.email, u]));

    const rows = grouped
      .map((g) => {
        const u = byEmail.get(g._id);
        const averagePercent = g.totalMarks > 0 ? (g.totalScore / g.totalMarks) * 100 : 0;
        return {
          name: u?.name || g._id.split('@')[0],
          email: g._id,
          batchBranch: [u?.batch, u?.branch].filter(Boolean).join(' / '),
          testsCompleted: g.testsCompleted,
          totalScore: g.totalScore,
          averagePercent: Math.round(averagePercent * 100) / 100
        };
      })
      .sort((a, b) => b.averagePercent - a.averagePercent || b.totalScore - a.totalScore)
      .map((row, i) => ({ rank: i + 1, ...row }));

    const totalStudents = await User.countDocuments({ role: 'student', isApproved: true });
    return res.json({ totalStudents, rows });
  } catch (err) {
    console.error('getLeaderboard error:', err);
    return res.status(500).json({ message: 'Server error fetching the leaderboard.' });
  }
};

export const checkAttempted = async (req, res) => {
  try {
    const { examId, email } = req.query;
    if (!examId || !email) return res.status(400).json({ message: 'examId and email are required.' });
    const existing = await Result.findOne({ examId, studentEmail: email.toLowerCase().trim() });
    return res.json({ attempted: !!existing });
  } catch (err) {
    console.error('checkAttempted error:', err);
    return res.status(500).json({ message: 'Server error checking attempt status.' });
  }
};

export const submitResult = async (req, res) => {
  try {
    const { studentEmail, examId, examTitle, score, totalQuestions, totalMarks, studentAnswers } = req.body;
    if (!studentEmail || !examId || score === undefined || totalQuestions === undefined) {
      return res.status(400).json({ message: 'Missing required result fields.' });
    }

    const result = await Result.create({
      studentEmail: studentEmail.toLowerCase().trim(),
      examId,
      examTitle,
      score,
      totalQuestions,
      totalMarks,
      studentAnswers
    });
    return res.status(201).json(toClientResult(result));
  } catch (err) {
    if (err.code === 11000) {
      // Unique index on (examId, studentEmail) caught a double-submit race.
      return res.status(409).json({ message: 'This exam has already been submitted.' });
    }
    console.error('submitResult error:', err);
    return res.status(500).json({ message: 'Server error saving result.' });
  }
};

function toClientResult(result) {
  const obj = result.toObject();
  return { ...obj, id: obj._id.toString(), examId: obj.examId.toString() };
}
