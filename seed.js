const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('./config/db');
const User = require('./models/User');
const Quest = require('./models/Quest');

const seedData = async () => {
    try {
        await connectDB();
        console.log("Connected to MongoDB for seeding.");

        await User.deleteMany();
        await Quest.deleteMany();

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash('1234', salt);

        const u1 = await User.create({
            username: 'commander',
            email: 'commander@antigravity.sys',
            password: hashedPassword,
            bio: 'Chief Gravity Officer of Sector 9.'
        });

        await Quest.create({
            title: 'Suborbital Calibration',
            gravityLevel: 20,
            description: 'Recalibrating the local mass fields to 20%.',
            userId: u1._id
        });

        await Quest.create({
            title: 'Deep Space Float',
            gravityLevel: 0,
            description: 'Experience pure zero gravity in Sector 9.',
            userId: u1._id
        });

        console.log('Antigravity Database seeded successfully.');
        process.exit();
    } catch (error) {
        console.error('Error with data import', error);
        process.exit(1);
    }
};

seedData();
