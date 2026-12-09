
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");

const applicantSchema = new mongoose.Schema({

    submitted: {
        type: String,
        required: true,
        maxlength: 100
    },

    visa: {
        type: String,
        default: "Not submitted",
        maxlength: 100
    },

    name: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: 100
    },

    requestGroupId: {
        type: String,
        default: "LOCAL-001",
        maxlength: 100
    },

    status: {
        type: String,
        enum: [
            "Local draft",
            "Local complete (not submitted)"
        ],
        default: "Local draft"
    },

    createdBy: {
        type: String,
        required: true,
        index: true
    }

}, {
    timestamps: true
});

const Applicant = mongoose.models.Applicant ||
    mongoose.model("Applicant", applicantSchema);

function localId(value) {

    if (typeof value !== "string") return "";

    value = value.trim();

    if (!value || value.length > 94) return "";

    return /^LOCAL-/i.test(value)
        ? value
        : "LOCAL-" + value.replace(/^DEMO-/i, "");

}

function validate(body) {

    const name = typeof body.name === "string"
        ? body.name.trim()
        : "";

    if (!name || name.length > 100) {
        throw new Error("Invalid applicant name");
    }

    const submitted = localId(
        body.submitted || randomUUID()
    );

    const visa = !body.visa ||
        body.visa === "Not submitted"
        ? "Not submitted"
        : localId(body.visa);

    const requestGroupId = localId(
        body.requestGroupId || "LOCAL-001"
    );

    const status = body.status || "Local draft";

    if (!submitted || !visa || !requestGroupId) {
        throw new Error("Invalid local reference");
    }

    if (![
        "Local draft",
        "Local complete (not submitted)"
    ].includes(status)) {
        throw new Error("Invalid internal status");
    }

    return {
        submitted,
        visa,
        name,
        requestGroupId,
        status
    };

}

module.exports = function(app, requireAdmin) {

    // GET ALL APPLICANTS

    app.get("/api/applicants", requireAdmin, async (req, res) => {

        try {

            const applicants = await Applicant.find({
                createdBy: req.session.user.id
            }).sort({
                createdAt: -1
            }).lean();

            res.json({
                success: true,
                total: applicants.length,
                applicants
            });

        } catch {

            res.status(500).json({
                success: false,
                message: "Unable to load applicants"
            });

        }

    });


    // ADD APPLICANT

    app.post("/api/applicants", requireAdmin, async (req, res) => {

        if (!req.is("application/json")) {
            return res.sendStatus(415);
        }

        let data;

        try {
            data = validate(req.body || {});
        } catch {
            return res.status(400).json({
                success: false,
                message: "Invalid applicant information"
            });
        }

        try {

            const applicant = await Applicant.create({
                ...data,
                createdBy: req.session.user.id
            });

            res.status(201).json({
                success: true,
                applicant
            });

        } catch {

            res.status(500).json({
                success: false,
                message: "Unable to save applicant"
            });

        }

    });


    // UPDATE APPLICANT

    app.put("/api/applicants/:id", requireAdmin, async (req, res) => {

        if (!req.is("application/json")) {
            return res.sendStatus(415);
        }

        if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
            return res.sendStatus(400);
        }

        let data;

        try {
            data = validate(req.body || {});
        } catch {
            return res.status(400).json({
                success: false,
                message: "Invalid applicant information"
            });
        }

        try {

            const applicant = await Applicant.findOneAndUpdate({

                _id: req.params.id,
                createdBy: req.session.user.id

            }, {

                $set: data

            }, {

                new: true,
                runValidators: true

            });

            if (!applicant) {
                return res.sendStatus(404);
            }

            res.json({
                success: true,
                applicant
            });

        } catch {

            res.status(500).json({
                success: false,
                message: "Unable to update applicant"
            });

        }

    });


    // DELETE APPLICANT

    app.delete("/api/applicants/:id", requireAdmin, async (req, res) => {

        if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
            return res.sendStatus(400);
        }

        try {

            const applicant = await Applicant.findOneAndDelete({

                _id: req.params.id,
                createdBy: req.session.user.id

            });

            if (!applicant) {
                return res.sendStatus(404);
            }

            res.json({
                success: true,
                message: "Applicant deleted"
            });

        } catch {

            res.status(500).json({
                success: false,
                message: "Unable to delete applicant"
            });

        }

    });

};
