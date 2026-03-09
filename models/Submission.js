const mongoose = require('mongoose');

const submissionSchema = new mongoose.Schema({
    questId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Quest',
        required: true
    },
    studentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    proofTitle: {
        type: String,
        required: [true, 'Proof title is required']
    },
    proofText: {
        type: String,
        required: [true, 'Proof description is required']
    },
    proofPhoto: {
        type: String,
        // Base64 string can be long, so String is appropriate
    },
    status: {
        type: String,
        enum: ['pending', 'accepted', 'rejected'],
        default: 'pending'
    }
}, { timestamps: true });

module.exports = mongoose.model('Submission', submissionSchema);
