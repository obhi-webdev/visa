

// VERCEL COMPATIBILITY V1

if (process.env.VERCEL !== "1") {
    require("dotenv").config({
        path: require("node:path").join(__dirname, ".env")
    });
}

if (
    process.env.VERCEL === "1" &&
    !process.env.APP_ORIGIN &&
    process.env.VERCEL_PROJECT_PRODUCTION_URL
) {
    process.env.APP_ORIGIN =
        "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL;
}


const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const mongoStoreModule = require("connect-mongo");
const MongoStore = mongoStoreModule.default || mongoStoreModule;
const { rateLimit } = require("express-rate-limit");

const app = express();
const PORT = Number(process.env.PORT || 5001);

if (!process.env.MONGODB_URI || !process.env.SESSION_SECRET) {
    throw new Error("Missing environment configuration");
}


app.disable("x-powered-by");

if (process.env.VERCEL === "1") {
    app.set("trust proxy", 1);
}


// SECURITY HARDENING V1

const helmet = require("helmet");

const production =
    process.env.NODE_ENV === "production";

const configuredOrigin =
    process.env.APP_ORIGIN;

if (production && !configuredOrigin) {
    throw new Error(
        "APP_ORIGIN is required in production"
    );
}

const allowedOrigins = new Set(
    production
        ? [new URL(configuredOrigin).origin]
        : [
            `http://127.0.0.1:${PORT}`,
            `http://localhost:${PORT}`
        ]
);

if (
    production &&
    new URL(configuredOrigin).protocol !== "https:"
) {
    throw new Error(
        "Production requires HTTPS"
    );
}

const allowedHosts = new Set(
    [...allowedOrigins].map(
        origin => new URL(origin).host
    )
);

if (
    production &&
    process.env.TRUST_LOCAL_PROXY === "1"
) {
    app.set("trust proxy", "loopback");
}

app.use(helmet({

    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'"],
            imgSrc: ["'self'", "data:"],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            formAction: ["'self'"],
            baseUri: ["'self'"],

            upgradeInsecureRequests:
                production ? [] : null
        }
    },

    strictTransportSecurity:
        production
            ? { maxAge: 31536000 }
            : false

}));

app.use((req, res, next) => {

    const host = req.get("host");

    if (!allowedHosts.has(host)) {

        return res.status(403).json({
            message: "Invalid host"
        });

    }

    if (production && !req.secure) {

        return res.status(403).json({
            message: "HTTPS required"
        });

    }

    res.setHeader(
        "Cache-Control",
        "no-store"
    );

    res.setHeader(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=()"
    );

    next();

});

app.use("/api", (req, res, next) => {

    const unsafeMethods = [
        "POST",
        "PUT",
        "PATCH",
        "DELETE"
    ];

    if (!unsafeMethods.includes(req.method)) {
        return next();
    }

    const origin = req.get("origin");

    if (!origin || !allowedOrigins.has(origin)) {

        return res.status(403).json({
            success: false,
            message: "Invalid request origin"
        });

    }

    next();

});



app.use(express.json({ limit: "16kb" }));

app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
});

const User = mongoose.model("User", new mongoose.Schema({
    username: {
        type: String,
        required: true,
        unique: true
    },
    passwordHash: {
        type: String,
        required: true
    },
    passwordVersion: {
        type: Number,
        default: 0
    },
    role: {
        type: String,
        default: "admin"
    }
}));


async function requireAdmin(req, res, next) {

    try {

        const account = req.session.user;

        if (!account || account.role !== "admin") {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        const user = await User.findById(account.id)
            .select("role passwordVersion");

        if (
            !user ||
            user.role !== "admin" ||
            (user.passwordVersion || 0) !==
            (account.passwordVersion || 0)
        ) {
            return res.status(401).json({
                message: "Session expired. Please sign in again."
            });
        }

        next();

    } catch {
        res.status(500).json({
            message: "Authentication check failed"
        });
    }

}

async function start() {
    await mongoose.connect(process.env.MONGODB_URI, {
        dbName: "visa_management"
    });

    console.log("MongoDB Connected Successfully");

    app.use(session({
        name: "workspace.sid",
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        store: MongoStore.create({
            client: mongoose.connection.getClient(),
            dbName: "visa_management"
        }),
        cookie: {
            httpOnly: true,
            sameSite: "strict",
            secure: production,
            maxAge: 8 * 60 * 60 * 1000
        }
    }));

    app.get("/api/health", (req, res) => {
        res.json({
            success: true,
            server: "Visa Management API",
            database: mongoose.connection.readyState === 1
                ? "connected"
                : "disconnected"
        });
    });

    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        message: {
            success: false,
            message: "Too many login attempts"
        }
    });

    app.post("/api/auth/login", loginLimiter, async (req, res) => {
        try {
            if (!req.is("application/json")) {
                return res.sendStatus(415);
            }

            const { username, password } = req.body || {};

            if (
                typeof username !== "string" ||
                typeof password !== "string" ||
                Buffer.byteLength(password) > 72
            ) {
                return res.sendStatus(400);
            }

            const user = await User.findOne({
                username: username.trim().toLowerCase()
            });

            if (
                !user ||
                !(await bcrypt.compare(password, user.passwordHash))
            ) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid username or password"
                });
            }

            req.session.regenerate(error => {
                if (error) return res.sendStatus(500);

                req.session.user = {
                    id: user.id,
                    username: user.username,
                    role: user.role,
                    passwordVersion: user.passwordVersion || 0
                };

                req.session.save(error => {
                    if (error) return res.sendStatus(500);

                    res.json({
                        success: true,
                        user: req.session.user
                    });
                });
            });

        } catch (error) {
            res.status(500).json({
                success: false,
                message: "Login failed"
            });
        }
    });

    app.get("/api/auth/me", requireAdmin, (req, res) => {
        res.json({
            success: true,
            user: req.session.user
        });
    });

    app.post("/api/auth/logout", requireAdmin, (req, res) => {
        if (!req.is("application/json")) {
            return res.sendStatus(415);
        }

        req.session.destroy(error => {
            if (error) return res.sendStatus(500);

            res.clearCookie("workspace.sid");

            res.json({
                success: true,
                message: "Logged out successfully"
            });
        });
    });


    // FRONTEND INTEGRATION V1

    const path = require("node:path");
    
const frontend = path.resolve(__dirname, "..");
const fs = require("node:fs");

const frontendFiles = {
    "index.html": fs.readFileSync(path.join(__dirname, "..", "index.html")),
    "style.css": fs.readFileSync(path.join(__dirname, "..", "style.css")),
    "script.js": fs.readFileSync(path.join(__dirname, "..", "script.js")),
    "login.js": fs.readFileSync(path.join(__dirname, "..", "login.js")),
    "login.css": fs.readFileSync(path.join(__dirname, "..", "login.css"))
};


    function sendFrontend(filename) {
        return (req, res) => {
            res.setHeader("Cache-Control", "no-store");
            res.type(filename).send(frontendFiles[filename]);
        };
    }

    app.get(
        ["/", "/index.html"],
        sendFrontend("index.html")
    );

    app.get(
        "/style.css",
        sendFrontend("style.css")
    );

    app.get(
        "/login.css",
        sendFrontend("login.css")
    );

    app.get(
        "/login.js",
        sendFrontend("login.js")
    );

    app.get(
        "/script.js",
        requireAdmin,
        sendFrontend("script.js")
    );


    // APPLICANT DATABASE API V1

    require("./applicant-routes")(app, requireAdmin);


    // COMPANY API V1

    require("./company-routes")(app, requireAdmin);

    // CLIENT PORTAL V1
    require("./client-routes")(app);


    // PASSWORD MANAGEMENT V1

    const passwordLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 5,
        message: {
            message: "Too many attempts. Try again in 15 minutes."
        }
    });

    app.post(
        "/api/auth/change-password",
        requireAdmin,
        passwordLimiter,
        async (req, res) => {

            try {

                if (!req.is("application/json")) {
                    return res.sendStatus(415);
                }

                const {
                    currentPassword,
                    newPassword,
                    confirmPassword
                } = req.body || {};

                if (
                    typeof currentPassword !== "string" ||
                    typeof newPassword !== "string" ||
                    typeof confirmPassword !== "string"
                ) {
                    return res.status(400).json({
                        message: "Invalid password information"
                    });
                }

                if (
                    newPassword.length < 12 ||
                    Buffer.byteLength(newPassword) > 72 ||
                    Buffer.byteLength(currentPassword) > 72
                ) {
                    return res.status(400).json({
                        message: "Use at least 12 characters and at most 72 bytes."
                    });
                }

                if (newPassword !== confirmPassword) {
                    return res.status(400).json({
                        message: "New passwords do not match"
                    });
                }

                if (currentPassword === newPassword) {
                    return res.status(400).json({
                        message: "Choose a different password"
                    });
                }

                const user = await User.findById(
                    req.session.user.id
                );

                if (
                    !user ||
                    !(await bcrypt.compare(
                        currentPassword,
                        user.passwordHash
                    ))
                ) {
                    return res.status(400).json({
                        message: "Current password is incorrect"
                    });
                }

                const passwordHash = await bcrypt.hash(
                    newPassword,
                    12
                );

                const updated = await User.updateOne(
                    {
                        _id: user._id,
                        passwordHash: user.passwordHash
                    },
                    {
                        $set: { passwordHash },
                        $inc: { passwordVersion: 1 }
                    }
                );

                if (updated.modifiedCount !== 1) {
                    return res.status(409).json({
                        message: "Password changed elsewhere. Sign in again."
                    });
                }

                req.session.destroy(() => {

                    res.clearCookie("workspace.sid");

                    res.json({
                        success: true,
                        message: "Password changed. Please sign in again."
                    });

                });

            } catch {

                res.status(500).json({
                    message: "Unable to change password"
                });

            }

        }
    );




    // SECURITY ERROR HANDLING

    app.use((req, res) => {

        res.status(404).json({
            success: false,
            message: "Resource not found"
        });

    });

    app.use((err, req, res, next) => {

        if (res.headersSent) {
            return next(err);
        }

        const status =
            err.status === 400 ? 400 :
            err.status === 413 ? 413 : 500;

        console.error(
            "Request error:",
            err.name || "Error"
        );

        res.status(status).json({
            success: false,
            message: status === 400
                ? "Invalid request"
                : status === 413
                    ? "Request too large"
                    : "Internal server error"
        });

    });

    // PRODUCTION BIND CONFIG
    if (require.main === module) {
    app.listen(
        PORT,
        process.env.NODE_ENV === "production"
            ? "0.0.0.0"
            : "127.0.0.1", () => {
        console.log("Backend running:");
        console.log(`http://127.0.0.1:${PORT}`);
    });
    }
}


const ready = start();

ready.catch(error => {
    console.error("Backend initialization failed:", error.name);

    if (require.main === module) {
        process.exit(1);
    }
});

module.exports = { app, ready };
