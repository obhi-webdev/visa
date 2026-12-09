require("dotenv").config();

const mongoose = require("mongoose");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const GROUP = "LOCAL-001";

const allowedStatuses = [
    "Local draft",
    "Local complete (not submitted)"
];

function localId(value) {
    if (typeof value !== "string") return "";

    value = value.trim();

    if (!value || value.length > 100) return "";

    if (/^LOCAL-/i.test(value)) {
        return "LOCAL-" + value.slice(6);
    }

    const result =
        "LOCAL-" + value.replace(/^DEMO-/i, "");

    return result.length <= 100 ? result : "";
}

function validGroup(value) {
    return /^LOCAL-[a-zA-Z0-9_-]{1,94}$/.test(value);
}

function safeText(value, limit) {
    if (typeof value !== "string") return "";
    const result = value.trim();
    return result.length <= limit ? result : "";
}

async function backup(db, owner) {

    const directory = path.join(
        os.homedir(),
        "visa-private-backups"
    );

    fs.mkdirSync(directory, {
        recursive: true,
        mode: 0o700
    });

    fs.chmodSync(directory, 0o700);

    const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-");

    const filename = path.join(
        directory,
        `workspace-${stamp}.json`
    );

    const data = {

        exportedAt: new Date().toISOString(),

        applicants: await db.collection("applicants")
            .find({ createdBy: owner })
            .toArray(),

        companies: await db.collection("companies")
            .find({ owner })
            .toArray()

    };

    fs.writeFileSync(
        filename,
        JSON.stringify(data, null, 2),
        {
            mode: 0o600,
            flag: "wx"
        }
    );

    console.log("Backup created:", filename);
    console.log("Applicants:", data.applicants.length);
    console.log("Companies:", data.companies.length);

}

async function main() {

    const mode = process.argv[2];
    const filename = process.argv[3];

    if (!["--backup", "--preview", "--apply"].includes(mode)) {
        throw new Error("Use --backup, --preview or --apply.");
    }

    await mongoose.connect(process.env.MONGODB_URI, {
        dbName: "visa_management"
    });

    const db = mongoose.connection.db;

    const admin = await db.collection("users").findOne({
        username: "admin",
        role: "admin"
    });

    if (!admin) {
        throw new Error("Admin account not found.");
    }

    const owner = String(admin._id);

    if (mode === "--backup") {
        await backup(db, owner);
        return;
    }

    if (!filename || !fs.existsSync(filename)) {
        throw new Error("Export file not found.");
    }

    const data = JSON.parse(
        fs.readFileSync(filename, "utf8")
    );

    const applicants = [];
    const companies = new Map();

    let skipped = 0;

    function addApplicant(item, groupId) {

        if (
            !item ||
            !allowedStatuses.includes(item.status)
        ) {
            skipped++;
            return;
        }

        const name = safeText(item.name, 100);
        const submitted = localId(item.submitted);

        const visa = !item.visa ||
            item.visa === "Not submitted"
                ? "Not submitted"
                : localId(item.visa);

        if (
            !name ||
            !submitted ||
            !visa ||
            !validGroup(groupId)
        ) {
            skipped++;
            return;
        }

        applicants.push({
            name,
            submitted,
            visa,
            requestGroupId: groupId,
            status: item.status,
            createdBy: owner
        });

    }

    for (const item of data.applicants || []) {
        addApplicant(item, GROUP);
    }

    for (const draft of data.drafts || []) {

        if (!draft || !Array.isArray(draft.applicants)) {
            skipped++;
            continue;
        }

        const groupId = localId(draft.id);

        if (!validGroup(groupId)) {
            skipped++;
            continue;
        }

        const company = safeText(draft.company, 150);

        if (
            company &&
            company.toUpperCase() !== "EXAMPLE COMPANY LTD" &&
            !companies.has(groupId)
        ) {

            companies.set(groupId, {
                groupId,
                company,
                registration: safeText(
                    draft.registration,
                    100
                ),
                tin: safeText(draft.tin, 100),
                owner
            });

        }

        for (const item of draft.applicants) {
            addApplicant(item, groupId);
        }

    }

    const applicantCollection =
        db.collection("applicants");

    const companyCollection =
        db.collection("companies");

    const pending = [];
    const seen = new Set();

    let duplicates = 0;

    for (const item of applicants) {

        const key = JSON.stringify([
            item.requestGroupId,
            item.submitted
        ]);

        if (seen.has(key)) {
            duplicates++;
            continue;
        }

        seen.add(key);

        const existing = await applicantCollection.findOne({

            createdBy: owner,
            submitted: item.submitted,
            requestGroupId: item.requestGroupId

        });

        if (existing) {
            duplicates++;
            continue;
        }

        pending.push(item);

    }

    const pendingCompanies = [];

    for (const company of companies.values()) {

        const existing = await companyCollection.findOne({
            owner,
            groupId: company.groupId
        });

        if (!existing) {
            pendingCompanies.push(company);
        }

    }

    console.log("==============================");
    console.log("New applicants:", pending.length);
    console.log("Duplicate applicants:", duplicates);
    console.log("New companies:", pendingCompanies.length);
    console.log("Invalid or sample records skipped:", skipped);
    console.log("==============================");

    if (mode === "--preview") {
        console.log("PREVIEW ONLY: No database changes.");
        return;
    }

    await backup(db, owner);

    let imported = 0;
    let companyImported = 0;

    for (const [index, item] of pending.entries()) {

        const date = new Date(Date.now() - index);

        const result = await applicantCollection.updateOne(
            {
                createdBy: owner,
                submitted: item.submitted,
                requestGroupId: item.requestGroupId
            },
            {
                $setOnInsert: {
                    ...item,
                    createdAt: date,
                    updatedAt: date
                }
            },
            {
                upsert: true
            }
        );

        imported += result.upsertedCount;

    }

    for (const item of pendingCompanies) {

        const result = await companyCollection.updateOne(
            {
                owner,
                groupId: item.groupId
            },
            {
                $setOnInsert: {
                    ...item,
                    createdAt: new Date(),
                    updatedAt: new Date()
                }
            },
            {
                upsert: true
            }
        );

        companyImported += result.upsertedCount;

    }

    console.log("==============================");
    console.log("MIGRATION COMPLETE");
    console.log("Applicants imported:", imported);
    console.log("Companies imported:", companyImported);
    console.log("Existing records preserved.");
    console.log("==============================");

}

main()
    .catch(error => {
        console.error("ERROR:", error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
