
require("dotenv").config({
    path: require("node:path").join(__dirname, ".env")
});

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { Client } = require("./client-routes");

async function main() {

    let input = "";

    for await (const chunk of process.stdin) {
        input += chunk;
    }

    const data = JSON.parse(input);

    const username = data.username.trim().toLowerCase();

    if (!/^[a-z0-9_.-]{3,64}$/.test(username)) {
        throw new Error("Invalid username.");
    }

    if (
        data.password.length < 12 ||
        Buffer.byteLength(data.password) > 72
    ) {
        throw new Error("Use 12 characters minimum and 72 bytes maximum.");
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
        throw new Error("Admin not found.");
    }

    const owner = String(admin._id);

    const company = await db.collection("companies").findOne({
        owner,
        groupId: data.groupId
    });

    if (!company) {
        throw new Error("Save company information for this group first.");
    }

    await Client.init();

    const existing = await Client.findOne({ username });

    if (existing) {
        throw new Error("Client username already exists.");
    }

    await Client.create({
        username,
        passwordHash: await bcrypt.hash(data.password, 12),
        owner,
        groupId: data.groupId,
        active: true
    });

    console.log("CLIENT ACCOUNT CREATED");
    console.log("Username:", username);
    console.log("Assigned group:", data.groupId);

}

main()
    .catch(error => {
        console.error("ERROR:", error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
