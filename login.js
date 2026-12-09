
(function () {

    "use strict";

    document.body.classList.add("workspace-locked");

    const screen = document.createElement("section");

    screen.id = "workspace-login";

    screen.innerHTML = `
        <div class="auth-card">

            <div class="auth-logo">CC</div>

            <h1>Computer Corner</h1>

            <p class="auth-subtitle">
                Administrator Login
            </p>

            <form id="workspace-login-form">

                <label for="auth-username">
                    Username
                </label>

                <input
                    id="auth-username"
                    type="text"
                    placeholder="Enter username"
                    autocomplete="username"
                    required
                >

                <label for="auth-password">
                    Password
                </label>

                <div class="auth-password-box">

                    <input
                        id="auth-password"
                        type="password"
                        placeholder="Enter password"
                        autocomplete="current-password"
                        required
                    >

                    <button type="button" id="auth-toggle">
                        Show
                    </button>

                </div>

                <p id="auth-error" role="alert" hidden></p>

                <button type="submit" class="auth-submit">
                    Sign In
                </button>

            </form>

            <p class="auth-footer">
                Computer Corner — Independent Visa Management System.
                Not an official government portal.
            </p>

        </div>
    `;

    document.body.append(screen);

    const form = document.querySelector("#workspace-login-form");
    const username = document.querySelector("#auth-username");
    const password = document.querySelector("#auth-password");
    const error = document.querySelector("#auth-error");
    const toggle = document.querySelector("#auth-toggle");
    const submit = form.querySelector(".auth-submit");

    let dashboardLoaded = false;

    function showError(message) {

        error.textContent = message;
        error.hidden = false;

    }

    async function api(url, options = {}) {

        const response = await fetch(url, {

            credentials: "same-origin",

            cache: "no-store",

            ...options,

            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            }

        });

        let data = {};

        try {
            data = await response.json();
        } catch {}

        return {
            ok: response.ok,
            status: response.status,
            data
        };

    }


    // PASSWORD MANAGEMENT UI V1

    function installPasswordEditor() {

        if (document.querySelector("#password-editor")) {
            return;
        }

        const toolbar = document.createElement("div");
        toolbar.className = "password-toolbar";

        const changeButton = document.createElement("button");

        changeButton.type = "button";
        changeButton.className = "change-password-btn";
        changeButton.textContent = "Change Password";

        toolbar.append(changeButton);

        const main = document.querySelector(".main");

        if (main) {
            main.before(toolbar);
        } else {
            document.body.append(toolbar);
        }

        const dialog = document.createElement("dialog");

        dialog.id = "password-editor";
        dialog.setAttribute("aria-labelledby", "password-title");

        dialog.innerHTML = `
            <form id="change-password-form">

                <h2 id="password-title">Change Password</h2>

                <p class="password-description">
                    Update your administrator password.
                </p>

                <label>
                    Current Password
                    <input
                        type="password"
                        name="currentPassword"
                        autocomplete="current-password"
                        required
                    >
                </label>

                <label>
                    New Password
                    <input
                        type="password"
                        name="newPassword"
                        autocomplete="new-password"
                        minlength="12"
                        required
                    >
                </label>

                <label>
                    Confirm New Password
                    <input
                        type="password"
                        name="confirmPassword"
                        autocomplete="new-password"
                        minlength="12"
                        required
                    >
                </label>

                <p id="password-error" role="alert" hidden></p>

                <div class="password-actions">

                    <button
                        type="button"
                        class="password-cancel"
                    >
                        Cancel
                    </button>

                    <button
                        type="submit"
                        class="password-save"
                    >
                        Update Password
                    </button>

                </div>

            </form>
        `;

        document.body.append(dialog);

        const form = dialog.querySelector("form");
        const error = dialog.querySelector("#password-error");
        const submit = dialog.querySelector(".password-save");

        changeButton.addEventListener("click", () => {

            form.reset();
            error.hidden = true;
            dialog.showModal();

        });

        dialog.querySelector(".password-cancel")
            .addEventListener("click", () => {
                dialog.close();
                form.reset();
            });

        form.addEventListener("submit", async event => {

            event.preventDefault();

            error.hidden = true;
            submit.disabled = true;
            submit.textContent = "Updating...";

            const data = Object.fromEntries(
                new FormData(form)
            );

            try {

                const result = await api(
                    "/api/auth/change-password",
                    {
                        method: "POST",
                        body: JSON.stringify(data)
                    }
                );

                if (result.status === 401) {
                    location.reload();
                    return;
                }

                if (!result.ok) {
                    error.textContent =
                        result.data.message ||
                        "Unable to update password";

                    error.hidden = false;
                    return;
                }

                form.reset();

                alert(
                    "Password changed successfully. Sign in again."
                );

                location.reload();

            } catch {

                error.textContent =
                    "Connection failed. Check the server and sign in again if necessary.";

                error.hidden = false;

            } finally {

                submit.disabled = false;
                submit.textContent = "Update Password";

            }

        });

    }


    async function openDashboard() {

        if (dashboardLoaded) return;

        await new Promise((resolve, reject) => {

            const script = document.createElement("script");

            script.src = "/script.js";

            script.onload = resolve;

            script.onerror = () => {
                script.remove();
                reject(new Error("Dashboard failed to load."));
            };

            document.body.append(script);

        });

        dashboardLoaded = true;

        const account = document.querySelector(".account");

        if (account) {

            const logout = document.createElement("button");

            logout.id = "workspace-logout";

            logout.type = "button";

            logout.textContent = "Logout";

            logout.addEventListener("click", async () => {

                logout.disabled = true;

                try {

                    const result = await api(
                        "/api/auth/logout",
                        {
                            method: "POST",
                            body: JSON.stringify({})
                        }
                    );

                    if (result.ok || result.status === 401) {
                        window.location.reload();
                    } else {
                        alert("Logout failed. Please try again.");
                    }

                } catch {

                    alert("Server connection failed.");

                } finally {

                    logout.disabled = false;

                }

            });

            account.append(logout);
            installPasswordEditor();

        }

        form.reset();

        screen.hidden = true;

        document.body.classList.remove("workspace-locked");

        requestAnimationFrame(() => {

            window.dispatchEvent(new Event("resize"));

        });

        window.scrollTo(0, 0);

    }

    toggle.addEventListener("click", () => {

        password.type =
            password.type === "password"
                ? "text"
                : "password";

        toggle.textContent =
            password.type === "password"
                ? "Show"
                : "Hide";

    });

    form.addEventListener("submit", async event => {

        event.preventDefault();

        submit.disabled = true;

        submit.textContent = "Signing in...";

        error.hidden = true;

        try {

            const result = await api("/api/auth/login", {

                method: "POST",

                body: JSON.stringify({

                    username: username.value.trim(),

                    password: password.value

                })

            });

            if (!result.ok) {

                showError(
                    result.data.message ||
                    "Unable to sign in."
                );

                password.value = "";

                return;

            }

            await openDashboard();

        } catch {

            showError("Server or dashboard connection failed.");

        } finally {

            submit.disabled = false;

            submit.textContent = "Sign In";

        }

    });

    async function checkSession() {

        submit.disabled = true;

        try {

            const result = await api("/api/auth/me");

            if (result.ok) {

                await openDashboard();

            } else if (result.status !== 401) {

                showError("Authentication server unavailable.");

            }

        } catch {

            showError("Unable to connect to backend server.");

        } finally {

            submit.disabled = false;

        }

    }

    checkSession();

})();
