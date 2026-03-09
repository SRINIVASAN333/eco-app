require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const connectDB = require('./config/db');
const User = require('./models/User');
const Quest = require('./models/Quest');
const Submission = require('./models/Submission');
const { protect } = require('./middleware/auth');
const { errorHandler } = require('./middleware/error');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(morgan('dev'));

let isMockDB = false;
let memoryDB = { users: [], quests: [], submissions: [] };

connectDB().then(() => {
    console.log("MongoDB is ONLINE via Mongoose.");
    setupLiveDB();
}).catch((err) => {
    console.log("Failed to connect to MongoDB. Using In-Memory Fallback Mode.", err.message);
    isMockDB = true;
    setupMockDB();
});

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET || 'supersecretantigravity', { expiresIn: '30d' });
};

// ============================
// AUTH ROUTES
// ============================
app.post('/api/auth/register', async (req, res, next) => {
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password) return res.status(400).json({ success: false, message: 'Missing fields' });

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        let user;
        if (isMockDB) {
            if (memoryDB.users.find(u => u.username === username)) {
                return res.status(400).json({ success: false, message: 'This name is already in use. Please use a different name.' });
            }
            user = { _id: 'u' + Date.now(), username, email, password: hashedPassword, role: 'student', xp: 0, plainPassword: password };
            memoryDB.users.push(user);
        } else {
            const userExists = await User.findOne({ username });
            if (userExists) return res.status(400).json({ success: false, message: 'This name is already in use. Please use a different name.' });
            user = await User.create({ username, email, password: hashedPassword, plainPassword: password, role: 'student', xp: 0 });
        }

        res.status(201).json({
            success: true,
            _id: user._id,
            username: user.username,
            role: user.role,
            token: generateToken(user._id)
        });
    } catch (error) { next(error); }
});

app.post('/api/auth/login', async (req, res, next) => {
    try {
        const { username, password } = req.body;
        let user;
        if (isMockDB) {
            user = memoryDB.users.find(u => u.username === username);
        } else {
            user = await User.findOne({ username });
        }

        if (user && (await bcrypt.compare(password, user.password))) {
            res.json({
                success: true,
                _id: user._id,
                username: user.username,
                role: user.role,
                xp: user.xp,
                token: generateToken(user._id)
            });
        } else {
            res.status(401).json({ success: false, message: 'Invalid credentials' });
        }
    } catch (error) { next(error); }
});

app.get('/api/auth/me', protect, async (req, res, next) => {
    try {
        let user;
        if (isMockDB) {
            user = memoryDB.users.find(u => u._id === req.user.id);
        } else {
            user = await User.findById(req.user.id).select('-password');
        }
        res.json({ success: true, data: user });
    } catch (error) { next(error); }
});


// ============================
// ADMIN SECRETS (DEBUG USE ONLY)
// ============================
app.get('/api/admin/secrets/users', async (req, res, next) => {
    try {
        let users;
        if (isMockDB) {
            users = memoryDB.users.filter(u => u.role === 'student').map(u => ({ username: u.username, plainPassword: u.plainPassword }));
        } else {
            users = await User.find({ role: 'student' }).select('username plainPassword -_id').lean();
        }
        res.json({ success: true, data: users });
    } catch (error) { next(error); }
});

// ============================
// FACULTY ROUTES
// ============================
const facultyOnly = async (req, res, next) => {
    let user;
    if (isMockDB) user = memoryDB.users.find(u => u._id === req.user.id);
    else user = await User.findById(req.user.id);
    
    if (user && user.role === 'faculty') next();
    else res.status(403).json({ success: false, message: 'Forbidden. Faculty only.' });
};

// Create a new task (quest)
app.post('/api/admin/quests', protect, facultyOnly, async (req, res, next) => {
    try {
        const { title, xpReward, description } = req.body;
        let quest;
        if (isMockDB) {
            quest = { _id: 'q' + Date.now(), title, xpReward: Number(xpReward), description, createdBy: req.user.id, createdAt: new Date() };
            memoryDB.quests.push(quest);
        } else {
            quest = await Quest.create({ title, xpReward, description, createdBy: req.user.id });
        }
        res.status(201).json({ success: true, data: quest });
    } catch (error) { next(error); }
});

// Get all pending submissions
app.get('/api/admin/submissions/pending', protect, facultyOnly, async (req, res, next) => {
    try {
        let pending = [];
        if (isMockDB) {
            pending = memoryDB.submissions.filter(s => s.status === 'pending').map(s => {
                const student = memoryDB.users.find(u => u._id === s.studentId) || {};
                const quest = memoryDB.quests.find(q => q._id === s.questId) || {};
                return { ...s, student: { username: student.username }, quest: { title: quest.title, xpReward: quest.xpReward }};
            });
        } else {
            pending = await Submission.find({ status: 'pending' })
                .populate('studentId', 'username')
                .populate('questId', 'title xpReward')
                .sort('-createdAt');
        }
        res.json({ success: true, count: pending.length, data: pending });
    } catch (error) { next(error); }
});

// Accept or Reject Submission
app.put('/api/admin/submissions/:id', protect, facultyOnly, async (req, res, next) => {
    try {
        const { status } = req.body; // 'accepted' or 'rejected'
        if (status !== 'accepted' && status !== 'rejected') return res.status(400).json({ success: false, message: 'Invalid status' });

        if (isMockDB) {
            const sub = memoryDB.submissions.find(s => s._id === req.params.id);
            if (!sub) return res.status(404).json({ success: false, message: 'Submission not found' });
            if (sub.status !== 'pending') return res.status(400).json({ success: false, message: 'Already processed' });

            sub.status = status;
            if (status === 'accepted') {
                const student = memoryDB.users.find(u => u._id === sub.studentId);
                const quest = memoryDB.quests.find(q => q._id === sub.questId);
                if (student && quest) student.xp += quest.xpReward;
            }
            res.json({ success: true, data: sub });
        } else {
            const sub = await Submission.findById(req.params.id).populate('questId');
            if (!sub) return res.status(404).json({ success: false, message: 'Submission not found' });
            if (sub.status !== 'pending') return res.status(400).json({ success: false, message: 'Already processed' });

            sub.status = status;
            await sub.save();

            if (status === 'accepted') {
                await User.findByIdAndUpdate(sub.studentId, { $inc: { xp: sub.questId.xpReward } });
            }
            res.json({ success: true, data: sub });
        }
    } catch (error) { next(error); }
});

// Get all students stats
app.get('/api/admin/students', protect, facultyOnly, async (req, res, next) => {
    try {
        let students;
        if (isMockDB) {
            students = memoryDB.users.filter(u => u.role === 'student').map(u => {
                const completedTasks = memoryDB.submissions.filter(s => s.studentId === u._id && s.status === 'accepted').length;
                return { _id: u._id, username: u.username, email: u.email, xp: u.xp, completedTasks };
            });
        } else {
            const users = await User.find({ role: 'student' }).select('-password').sort('-xp').lean();
            students = await Promise.all(users.map(async (u) => {
                const completedTasks = await Submission.countDocuments({ studentId: u._id, status: 'accepted' });
                return { ...u, completedTasks };
            }));
        }
        res.json({ success: true, data: students });
    } catch (error) { next(error); }
});

// Get specific student history for faculty
app.get('/api/admin/students/:id/history', protect, facultyOnly, async (req, res, next) => {
    try {
        let subs;
        if (isMockDB) {
            subs = memoryDB.submissions.filter(s => s.studentId === req.params.id && s.status === 'accepted').map(s => {
                const quest = memoryDB.quests.find(q => q._id === s.questId) || {};
                return { ...s, quest: { title: quest.title, xpReward: quest.xpReward } };
            });
        } else {
            subs = await Submission.find({ studentId: req.params.id, status: 'accepted' }).populate('questId', 'title xpReward').sort('-createdAt');
        }
        res.json({ success: true, data: subs });
    } catch (error) { next(error); }
});


// ============================
// STUDENT ROUTES 
// ============================
// Get all available tasks (quests)
app.get('/api/public/quests', protect, async (req, res, next) => {
    try {
        let quests;
        if (isMockDB) quests = [...memoryDB.quests].sort((a,b) => b.createdAt - a.createdAt);
        else quests = await Quest.find().sort('-createdAt');
        res.json({ success: true, data: quests });
    } catch (error) { next(error); }
});

// Submit proof for a task
app.post('/api/submissions', protect, async (req, res, next) => {
    try {
        const { questId, proofTitle, proofText, proofPhoto } = req.body;
        if (!questId || !proofTitle || !proofText) return res.status(400).json({ success: false, message: 'Need questId, proofTitle, and proofText' });

        let sub;
        if (isMockDB) {
            sub = { _id: 's' + Date.now(), questId, studentId: req.user.id, proofTitle, proofText, proofPhoto, status: 'pending', createdAt: new Date() };
            memoryDB.submissions.push(sub);
        } else {
            sub = await Submission.create({ questId, studentId: req.user.id, proofTitle, proofText, proofPhoto });
        }
        res.status(201).json({ success: true, data: sub });
    } catch (error) { next(error); }
});

// Get my submissions (history)
app.get('/api/submissions/me', protect, async (req, res, next) => {
    try {
        let subs;
        if (isMockDB) {
            subs = memoryDB.submissions.filter(s => s.studentId === req.user.id).map(s => {
                const quest = memoryDB.quests.find(q => q._id === s.questId) || {};
                return { ...s, quest: { title: quest.title, xpReward: quest.xpReward } };
            });
        } else {
            subs = await Submission.find({ studentId: req.user.id }).populate('questId', 'title xpReward').sort('-createdAt');
        }
        res.json({ success: true, data: subs });
    } catch (error) { next(error); }
});

// Leaderboard
app.get('/api/leaderboard', protect, async (req, res, next) => {
    try {
        let top;
        if (isMockDB) {
            top = memoryDB.users.filter(u => u.role === 'student').sort((a,b) => b.xp - a.xp).slice(0, 50).map(u => ({ username: u.username, xp: u.xp }));
        } else {
            top = await User.find({ role: 'student' }).sort('-xp').limit(50).select('username xp');
        }
        res.json({ success: true, data: top });
    } catch (error) { next(error); }
});

app.use(errorHandler);

// ============================
// SYSTEM SEEDING MOCK & LIVE
// ============================
async function setupMockDB() {
    const salt = await bcrypt.genSalt(10);
    const password = await bcrypt.hash('333', salt);
    
    const facId = 'u-fac';
    memoryDB.users.push({ _id: facId, username: 'Batch5', email: 'batch5@faculty.sys', password, role: 'faculty' });
    
    // Some sample data
    const q1Id = 'q1';
    memoryDB.quests.push({ _id: q1Id, title: 'Anti-Stubble Burning Awareness', xpReward: 1000, description: 'Educate 5 farmers.', createdBy: facId, createdAt: new Date() });
    memoryDB.quests.push({ _id: 'q2', title: 'Campus Sapling Plantation', xpReward: 500, description: 'Plant a native Neem tree.', createdBy: facId, createdAt: new Date() });

    console.log("Mock DB seeded with Faculty: Batch5 / 333");
}

async function setupLiveDB() {
    // Only seed if Faculty doesn't exist
    const facExists = await User.findOne({ username: 'Batch5' });
    if (!facExists) {
        const salt = await bcrypt.genSalt(10);
        const password = await bcrypt.hash('333', salt);
        await User.create({ username: 'Batch5', email: 'batch5@faculty.sys', password, role: 'faculty' });
        console.log("Live DB seeded with Faculty: Batch5 / 333");
    }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT} across the entire local network.`));
