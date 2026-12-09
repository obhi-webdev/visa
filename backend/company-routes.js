
const mongoose = require("mongoose");

const schema = new mongoose.Schema({
    groupId: {
        type: String,
        required: true
    },
    company: {
        type: String,
        required: true,
        maxlength: 150,
        trim: true
    },
    registration: {
        type: String,
        maxlength: 100,
        default: ""
    },
    tin: {
        type: String,
        maxlength: 100,
        default: ""
    },
    owner: {
        type: String,
        required: true
    }
}, {
    timestamps: true
});

schema.index(
    { owner: 1, groupId: 1 },
    { unique: true }
);

const Company = mongoose.models.Company ||
    mongoose.model("Company", schema);

module.exports = function(app, requireAdmin) {

    app.get("/api/companies", requireAdmin, async (req, res) => {

        try {

            const companies = await Company.find({
                owner: req.session.user.id
            }).lean();

            res.json({
                success: true,
                companies
            });

        } catch {

            res.status(500).json({
                message: "Unable to load company information"
            });

        }

    });

    app.put("/api/companies/:groupId", requireAdmin, async (req, res) => {

        if (!req.is("application/json")) {
            return res.sendStatus(415);
        }

        const groupId = req.params.groupId;

        if (!/^LOCAL-[a-zA-Z0-9_-]{1,94}$/.test(groupId)) {
            return res.status(400).json({
                message: "Invalid local group ID"
            });
        }

        const body = req.body || {};

        const fields = {
            company: 150,
            registration: 100,
            tin: 100
        };

        const data = {};

        for (const [key, limit] of Object.entries(fields)) {

            if (
                typeof body[key] !== "string" ||
                body[key].trim().length > limit
            ) {
                return res.status(400).json({
                    message: "Invalid company information"
                });
            }

            data[key] = body[key].trim();

        }

        if (!data.company) {
            return res.status(400).json({
                message: "Company name is required"
            });
        }

        try {

            const company = await Company.findOneAndUpdate({

                owner: req.session.user.id,
                groupId

            }, {

                $set: data

            }, {

                upsert: true,
                new: true,
                runValidators: true

            });

            res.json({
                success: true,
                company
            });

        } catch {

            res.status(500).json({
                message: "Unable to save company information"
            });

        }

    });

};
