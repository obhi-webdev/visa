
require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

async function main() {
    let password = "";

    for await (const chunk of process.stdin) {
        password += chunk;
    }

    if (
        password.length < 12 ||
        Buffer.byteLength(password) > 72
    ) {
        throw new Error("Use a password of at least 12 characters and at most 72 bytes.");
    }

    await mongoose.connect(process.env.MONGODB_URI, {
        dbName: "visa_management"
    });

    const User = mongoose.model("User", new mongoose.Schema({
        username: { type: String, unique: true },
        passwordHash: String,
        role: String
    }));

    await User.init();

    const existing = await User.findOne({
        username: "admin"
    });

    if (existing) {
        console.log("Admin already exists. No changes made.");
        return;
    }

    await User.create({
        username: "admin",
        passwordHash: await bcrypt.hash(password, 12),
        role: "admin"
    });

    console.log("Admin created successfully.");
}

main()
    .catch(error => {
        console.error(error.name, error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
