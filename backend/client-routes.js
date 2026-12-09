
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");

const Client = mongoose.models.WorkspaceClient ||
    mongoose.model("WorkspaceClient", new mongoose.Schema({

        username: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        passwordHash: {
            type: String,
            required: true
        },

        owner: {
            type: String,
            required: true
        },

        groupId: {
            type: String,
            required: true
        },

        active: {
            type: Boolean,
            default: true
        }

    }, { timestamps: true }));

module.exports = function(app) {

    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10
    });

    async function requireClient(req, res, next) {

        try {

            const session = req.session.user;

            if (!session || session.role !== "client") {
                return res.sendStatus(401);
            }

            const client = await Client.findById(session.id)
                .select("username owner groupId active");

            if (!client || !client.active) {
                return res.sendStatus(401);
            }

            req.clientAccount = client;

            next();

        } catch {
            res.sendStatus(500);
        }
    }

    app.post("/api/client/login", loginLimiter, async (req, res) => {

        try {

            if (!req.is("application/json")) {
                return res.sendStatus(415);
            }

            const { username, password } = req.body || {};

            if (
                typeof username !== "string" ||
                typeof password !== "string" ||
                username.length > 64 ||
                Buffer.byteLength(password) > 72
            ) {
                return res.sendStatus(400);
            }

            const client = await Client.findOne({
                username: username.trim().toLowerCase(),
                active: true
            });

            if (
                !client ||
                !(await bcrypt.compare(password, client.passwordHash))
            ) {
                return res.status(401).json({
                    message: "Invalid username or password"
                });
            }

            req.session.regenerate(error => {

                if (error) return res.sendStatus(500);

                req.session.user = {
                    id: client.id,
                    username: client.username,
                    role: "client"
                };

                req.session.save(error => {

                    if (error) return res.sendStatus(500);

                    res.json({ success: true });

                });
            });

        } catch {
            res.sendStatus(500);
        }

    });

    app.get("/api/client/records", requireClient, async (req, res) => {

        try {

            const client = req.clientAccount;
            const db = mongoose.connection.db;

            const company = await db.collection("companies")
                .findOne({
                    owner: client.owner,
                    groupId: client.groupId
                }, {
                    projection: {
                        _id: 0,
                        company: 1,
                        registration: 1,
                        tin: 1
                    }
                });

            const applicants = await db.collection("applicants")
                .find({
                    createdBy: client.owner,
                    requestGroupId: client.groupId
                }, {
                    projection: {
                        _id: 0,
                        submitted: 1,
                        visa: 1,
                        name: 1,
                        status: 1
                    }
                })
                .sort({ createdAt: -1 })
                .toArray();

            res.json({
                success: true,
                company,
                groupId: client.groupId,
                applicants
            });

        } catch {
            res.sendStatus(500);
        }

    });

    app.post("/api/client/logout", requireClient, (req, res) => {

        req.session.destroy(error => {

            if (error) return res.sendStatus(500);

            res.clearCookie("workspace.sid");

            res.json({ success: true });

        });

    });

    app.get("/client", (req, res) => {
        res.type("html").send(HTML);
    });

    app.get("/client/app.js", (req, res) => {
        res.type("js").send(JS);
    });

    app.get("/client/style.css", (req, res) => {
        res.type("css").send(CSS);
    });

};

module.exports.Client = Client;

const HTML = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Computer Corner | Client Portal</title>
    <link rel="stylesheet" href="/client/style.css">
    <script src="/client/app.js" defer></script>
</head>
<body>

<header>
    <div class="header-inner">
        <strong>Computer Corner</strong>
        <button id="logout" hidden>Logout</button>
    </div>

    <nav>Client Portal / My Requests</nav>

    <div class="notice">
        Independent internal management system.
        Not an official government visa portal.
    </div>
</header>

<section id="login" class="login-card" hidden>

    <h2>Client Login</h2>

    <form id="login-form">

        <label>
            Username
            <input name="username"
                   autocomplete="username"
                   required>
        </label>

        <label>
            Password
            <input name="password"
                   type="password"
                   autocomplete="current-password"
                   required>
        </label>

        <button type="submit">Sign In</button>

    </form>

    <p id="error" role="alert"></p>

</section>

<main id="dashboard" hidden>

    <h1>Internal Request List</h1>

    <section id="company" class="company-panel"></section>

    <section id="summary" class="summary"></section>

    <section id="applicants"></section>

    <p id="updated"></p>

</main>

<p id="connection-message" role="status"></p>

<footer>
    Computer Corner — Client Services
</footer>

</body>
</html>
`;

const JS = `
"use strict";

const login = document.querySelector("#login");
const dashboard = document.querySelector("#dashboard");
const form = document.querySelector("#login-form");
const logout = document.querySelector("#logout");
const error = document.querySelector("#error");
const message = document.querySelector("#connection-message");

let loading = false;

async function api(url, method = "GET", data) {

    const response = await fetch(url, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: {
            "Content-Type": "application/json"
        },
        body: data === undefined
            ? undefined
            : JSON.stringify(data)
    });

    const result = await response.json().catch(() => ({}));

    return {
        ok: response.ok,
        status: response.status,
        data: result
    };
}

function element(tag, className, text) {

    const node = document.createElement(tag);

    node.className = className || "";
    node.textContent = text || "";

    return node;
}

function field(label, value) {

    const box = element("div", "field");

    box.append(
        element("span", "label", label),
        element("strong", "value", String(value ?? ""))
    );

    return box;
}

function showLogin() {

    login.hidden = false;
    dashboard.hidden = true;
    logout.hidden = true;

    document.querySelector("#company").replaceChildren();
    document.querySelector("#applicants").replaceChildren();
    document.querySelector("#summary").replaceChildren();

}

function render(data) {

    const company = data.company || {};
    const records = data.applicants || [];

    document.querySelector("#company").replaceChildren(
        field("Company Name", company.company || "Not configured"),
        field("Registration Number", company.registration || "-"),
        field("TIN", company.tin || "-")
    );

    document.querySelector("#summary").replaceChildren(
        field("Local request group", data.groupId),
        field("Total applicants", records.length)
    );

    const container = document.querySelector("#applicants");

    container.replaceChildren();

    records.forEach(item => {

        const row = element("article", "applicant-row");

        row.append(
            field("Local request ID", item.submitted),
            field("Local visa reference", item.visa || "Not submitted"),
            field("First and last name", item.name)
        );

        const complete =
            item.status === "Local complete (not submitted)";

        const status = element("div", "field");

        status.append(
            element("span", "label", "Internal Status"),
            element(
                "span",
                complete ? "status complete" : "status draft",
                complete
                    ? "Internal complete (not submitted)"
                    : item.status === "Local draft"
                        ? "Draft"
                        : "Unknown internal status"
            )
        );

        row.append(status);
        container.append(row);

    });

    if (!records.length) {
        container.append(
            element("p", "empty", "No applicants available.")
        );
    }

    document.querySelector("#updated").textContent =
        "Last updated: " + new Date().toLocaleString();

    login.hidden = true;
    dashboard.hidden = false;
    logout.hidden = false;

}

async function refresh() {

    if (loading) return;

    loading = true;

    try {

        const result = await api("/api/client/records");

        if (result.status === 401) {
            showLogin();
            message.textContent = "";
            return;
        }

        if (!result.ok) {
            throw new Error("Unable to load records.");
        }

        render(result.data);

        message.textContent = "";

    } catch {

        message.textContent =
            "Connection unavailable. Records may not be current.";

        if (dashboard.hidden) {
            showLogin();
        }

    } finally {
        loading = false;
    }

}

form.addEventListener("submit", async event => {

    event.preventDefault();

    error.textContent = "";

    const submit = form.querySelector("button");

    submit.disabled = true;

    try {

        const result = await api("/api/client/login", "POST", {
            username: form.elements.username.value.trim(),
            password: form.elements.password.value
        });

        if (!result.ok) {

            error.textContent =
                result.data.message || "Unable to sign in.";

            return;

        }

        form.reset();

        await refresh();

    } catch {

        error.textContent = "Server connection failed.";

    } finally {

        submit.disabled = false;

    }

});

logout.addEventListener("click", async () => {

    try {

        const result = await api("/api/client/logout", "POST", {});

        if (result.ok || result.status === 401) {
            location.reload();
        } else {
            alert("Logout failed.");
        }

    } catch {
        alert("Server connection failed.");
    }

});

setInterval(() => {

    if (!dashboard.hidden && !document.hidden) {
        refresh();
    }

}, 15000);

document.addEventListener("visibilitychange", () => {

    if (!document.hidden && !dashboard.hidden) {
        refresh();
    }

});

refresh();
`;

const CSS = `
* {
    box-sizing: border-box;
}

[hidden] {
    display: none !important;
}

body {
    margin: 0;
    font-family: Arial, Helvetica, sans-serif;
    color: #24354f;
    background: #ffffff;
    min-height: 100vh;
}

header {
    position: sticky;
    top: 0;
    z-index: 100;
    color: white;
    background: #24354f;
}

.header-inner {
    max-width: 1180px;
    margin: auto;
    min-height: 65px;
    padding: 12px 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
}

nav {
    padding: 12px 20px;
    border-top: 1px solid #ffffff50;
    font-size: 13px;
}

.notice {
    background: #eef3f8;
    color: #24354f;
    text-align: center;
    padding: 8px 12px;
    font-size: 11px;
    line-height: 1.5;
}

main {
    width: 100%;
    max-width: 1180px;
    margin: auto;
    padding: 25px 20px 50px;
}

h1 {
    text-align: center;
    font-size: clamp(24px, 3vw, 38px);
    margin: 10px 0 30px;
}

.company-panel {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 18px 12px;
    gap: 20px;
    border-top: 1px solid #b8b8b8;
    border-bottom: 1px solid #b8b8b8;
}

.company-panel .value {
    border: 1px solid #b8b8b8;
    max-width: 290px;
    min-height: 32px;
    padding: 7px;
}

.summary {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 15px;
    padding: 15px 12px;
    border-bottom: 1px solid #b8b8b8;
}

.applicant-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 15px;
    padding: 14px 12px;
    border-bottom: 1px solid #b8b8b8;
}

.field {
    min-width: 0;
}

.label {
    display: block;
    margin-bottom: 5px;
    color: #737b85;
    font-size: 12px;
}

.value {
    display: block;
    font-size: 13px;
    line-height: 1.5;
    overflow-wrap: anywhere;
}

.status {
    display: block;
    font-size: 12px;
    padding: 5px 8px;
    overflow-wrap: anywhere;
}

.draft {
    background: #e8c344;
    color: #493900;
}

.complete {
    background: #217d36;
    color: white;
}

button {
    border: 0;
    padding: 10px 20px;
    background: #203c61;
    color: white;
    border-radius: 4px;
    cursor: pointer;
    font-weight: 600;
}

.login-card {
    width: calc(100% - 32px);
    max-width: 410px;
    margin: 60px auto;
    padding: 30px;
    border: 1px solid #dce2ea;
    border-radius: 8px;
}

.login-card h2 {
    text-align: center;
}

.login-card label {
    display: block;
    margin-bottom: 18px;
    font-size: 14px;
}

.login-card input {
    display: block;
    width: 100%;
    margin-top: 7px;
    padding: 12px;
    border: 1px solid #b8b8b8;
    border-radius: 4px;
    font-size: 16px;
}

.login-card button {
    width: 100%;
    min-height: 44px;
}

#error {
    color: #b91c1c;
    font-size: 13px;
}

#updated,
#connection-message,
.empty {
    color: #737b85;
    font-size: 12px;
    padding: 12px;
}

footer {
    padding: 20px;
    background: #24354f;
    color: white;
    text-align: center;
    font-size: 13px;
}

@media (max-width: 767px) {

    main {
        padding: 20px 12px 40px;
    }

    .applicant-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
    }

    .header-inner {
        padding: 10px 15px;
    }

}
`;
