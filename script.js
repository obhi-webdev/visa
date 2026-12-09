
"use strict";

const API = "/api/applicants";
const DEFAULT_GROUP = "LOCAL-001";

const list = document.querySelector("#request-list");
const form = document.querySelector("#request-form");
const message = document.querySelector("#storage-message");


// COMPANY FRONTEND V1

let applicants = [];
let companies = [];

let selectedGroup = DEFAULT_GROUP;
let busy = false;

function el(tag, className = "", text = "") {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function field(label, value) {
    const box = el("div", "field");

    box.append(
        el("span", "field-label", label),
        el("div", "value", String(value ?? ""))
    );

    return box;
}

function button(text, className, action) {
    const btn = el("button", className, text);
    btn.type = "button";
    btn.addEventListener("click", action);
    return btn;
}

function notify(text) {
    message.textContent = text;
}

async function request(url = API, method = "GET", data) {

    const options = {
        method,
        credentials: "same-origin",
        cache: "no-store"
    };

    if (data !== undefined) {
        options.headers = {
            "Content-Type": "application/json"
        };
        options.body = JSON.stringify(data);
    }

    const response = await fetch(url, options);

    if (response.status === 401) {
        location.reload();
        throw new Error("Session expired.");
    }

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            result.message || `Request failed: ${response.status}`
        );
    }

    return result;
}

function showPage(page) {

    document.querySelectorAll(".page").forEach(section => {
        section.hidden = section.id !== page;
    });

    document.querySelectorAll("[data-page]").forEach(btn => {
        const active = btn.dataset.page === page;
        btn.classList.toggle("active", active);

        if (active) {
            btn.setAttribute("aria-current", "page");
        } else {
            btn.removeAttribute("aria-current");
        }
    });

    window.scrollTo(0, 0);
}

function payload(applicant) {
    return {
        submitted: applicant.submitted,
        visa: applicant.visa,
        name: applicant.name,
        status: applicant.status,
        requestGroupId: applicant.requestGroupId || DEFAULT_GROUP
    };
}

async function loadApplicants() {

    
const [result, companyResult] = await Promise.all([
    request(),
    request("/api/companies")
]);

companies = Array.isArray(companyResult.companies)
    ? companyResult.companies
    : [];


    applicants = Array.isArray(result.applicants)
        ? result.applicants
        : [];

    render();
}

async function perform(action, successMessage) {

    if (busy) return false;

    busy = true;

    try {
        await action();
        await loadApplicants();
        notify(successMessage);
        return true;

    } catch (error) {
        notify(error.message);
        alert(error.message);
        return false;

    } finally {
        busy = false;
    }
}

function createApplicantForm(groupId) {

    const section = el("section", "add-applicant-section");

    section.innerHTML = `
        <div class="add-applicant-header">
            <h3>Add New Applicant</h3>
            <span>Internal applicant entry</span>
        </div>

        <form class="add-applicant-form">
            <div class="add-field">
                <label>
                    First and last name
                    <input
                        name="applicantName"
                        type="text"
                        placeholder="Enter applicant name"
                        maxlength="100"
                        required
                    >
                </label>
            </div>

            <button type="submit" class="add-applicant-btn">
                + Add Applicant
            </button>
        </form>
    `;

    const addForm = section.querySelector("form");

    addForm.addEventListener("submit", async event => {

        event.preventDefault();

        const name = addForm.elements.applicantName.value.trim();

        if (!name) return;

        await perform(
            () => request(API, "POST", {
                name,
                visa: "Not submitted",
                status: "Local draft",
                requestGroupId: groupId
            }),
            "Applicant saved to MongoDB."
        );

    });

    return section;
}

function createEditForm(applicant) {

    const editForm = el("form", "applicant-edit-form");

    editForm.hidden = true;

    editForm.innerHTML = `
        <h3>Edit Applicant Details</h3>

        <label>
            Local request ID
            <input name="submitted" maxlength="94" required>
        </label>

        <label>
            Local visa reference
            <input name="visa" maxlength="94" required>
        </label>

        <label>
            First and last name
            <input name="fullName" maxlength="100" required>
        </label>

        <div class="edit-form-buttons">
            <button type="submit" class="edit-save-btn">
                Save Changes
            </button>

            <button type="button" class="edit-cancel-btn">
                Cancel
            </button>
        </div>
    `;

    editForm.elements.submitted.value = applicant.submitted;
    editForm.elements.visa.value = applicant.visa;
    editForm.elements.fullName.value = applicant.name;

    editForm.querySelector(".edit-cancel-btn")
        .addEventListener("click", () => {
            editForm.reset();
            editForm.elements.submitted.value = applicant.submitted;
            editForm.elements.visa.value = applicant.visa;
            editForm.elements.fullName.value = applicant.name;
            editForm.hidden = true;
        });

    editForm.addEventListener("submit", async event => {

        event.preventDefault();

        const data = {
            ...payload(applicant),
            submitted: editForm.elements.submitted.value.trim(),
            visa: editForm.elements.visa.value.trim(),
            name: editForm.elements.fullName.value.trim()
        };

        if (!data.submitted || !data.visa || !data.name) {
            return;
        }

        await perform(
            () => request(
                `${API}/${applicant._id}`,
                "PUT",
                data
            ),
            "Applicant updated in MongoDB."
        );

    });

    return editForm;
}

function createApplicantRow(applicant) {

    const row = el("div", "applicant-row");

    row.append(
        field("Submitted request ID", "Internal ref: " + String(applicant.submitted ?? "").replace(/^LOCAL-/i, "")),
        field("Local visa reference", applicant.visa),
        field("First and last name", applicant.name)
    );

    const completed =
        applicant.status === "Local complete (not submitted)";

    const status = el("div", "field");

    status.append(
        el("span", "field-label", "Internal Status"),
        el(
            "span",
            completed ? "status local-completed" : "status draft",
            completed
                ? "Internal Processing Complete (not submitted)"
                : "Local draft"
        )
    );

    status.append(
        button(
            completed ? "Return to Draft" : "Mark Complete",
            "complete-btn",
            async () => {

                await perform(
                    () => request(
                        `${API}/${applicant._id}`,
                        "PUT",
                        {
                            ...payload(applicant),
                            status: completed
                                ? "Local draft"
                                : "Local complete (not submitted)"
                        }
                    ),
                    "Internal status updated."
                );

            }
        )
    );

    row.append(status);

    const actions = el("div", "applicant-edit-actions");
    const editForm = createEditForm(applicant);

    const editButton = button(
        "Edit Details",
        "applicant-edit-btn",
        () => {
            editForm.hidden = !editForm.hidden;

            if (!editForm.hidden) {
                editForm.elements.submitted.focus();
            }
        }
    );

    const deleteButton = button(
        "Delete",
        "applicant-delete-btn",
        async () => {

            if (!confirm(
                "Delete this internal applicant record permanently?"
            )) return;

            await perform(
                () => request(
                    `${API}/${applicant._id}`,
                    "DELETE"
                ),
                "Applicant deleted from MongoDB."
            );

        }
    );

    actions.append(editButton, deleteButton);

    row.append(actions, editForm);

    return row;
}



// SEPARATE MANAGEMENT PAGE V2

const managementPage = document.querySelector("#submission");
const managementList = el("div", "management-list");
managementList.id = "management-list";
managementPage.append(managementList);

form.hidden = true;

const managementTitle = managementPage.querySelector("h1");
if (managementTitle) {
    managementTitle.textContent = "Manage Applicants";
}

const requestTitle = document.querySelector("#requests h1");
if (requestTitle) {
    requestTitle.textContent = "List of requests sent to date";
}

const manageNav = document.querySelector('[data-page="submission"]');
if (manageNav) {
    manageNav.textContent = "Manage Applicants";
}

const requestNav = document.querySelector('[data-page="requests"]');
if (requestNav) {
    requestNav.textContent = "My requests";
}

const independentNotice = document.querySelector(".demo-notice");
if (independentNotice) {
    independentNotice.textContent =
        "Computer Corner — Independent Visa Management System — Not an official government portal. Sample records only.";
}

function formatStatus(applicant) {
    if (applicant.status === "Local complete (not submitted)") {
        return {
            text: "Internal complete (not submitted)",
            className: "status approved"
        };
    }

    return {
        text: "Draft request",
        className: "status draft"
    };
}

function formatDateTime(value) {
    if (!value) return "-";

    try {
        return new Date(value).toLocaleString();
    } catch {
        return "-";
    }
}

function createActionField(groupId) {
    const box = el("div", "field action-field");
    box.append(
        el("span", "field-label", "New Visa D Application"),
        button("Start", "primary start-button", () => {
            selectedGroup = groupId;
            showPage("submission");
            window.scrollTo({ top: 0, behavior: "smooth" });
        })
    );
    return box;
}

function createReadOnlyRow(applicant) {
    const row = el("div", "applicant-row readonly-row");

    row.append(
        field("Submitted request ID", "Internal ref: " + String(applicant.submitted ?? "").replace(/^LOCAL-/i, "")),
        field(
            "Visa request ID",
            applicant.visa === "Not submitted"
                ? "-"
                : applicant.visa
        ),
        field("First and last name", applicant.name)
    );

    const statusInfo = formatStatus(applicant);
    const status = el("div", "field");

    status.append(
        el("span", "field-label", "Status"),
        el("span", statusInfo.className, statusInfo.text)
    );

    row.append(status);

    return row;
}

function createReferenceSummary(groupId, records, info, editable, details) {
    const summary = el("div", "summary reference-summary");

    const firstRecord = records[0] || {};
    const totalCount = records.length;
    const submittedBy = info.company || "Not configured";

    summary.append(
        field("Internal group ID", String(groupId ?? "").replace(/^LOCAL-/i, "")),
        field(
            "Closer request basis",
            "Internal processing"
        ),
        field("Total number of individual request", totalCount),
        field("Date and time", formatDateTime(firstRecord.createdAt)),
        field("Submitted by", submittedBy)
    );

    const insightWrap = el("div", "field insight-field");
    const insightButton = button(
        "Insight into the request",
        "primary insight reference-insight",
        () => {
            details.hidden = !details.hidden;
            insightButton.setAttribute(
                "aria-expanded",
                String(!details.hidden)
            );
        }
    );

    insightButton.setAttribute("aria-expanded", "true");
    insightWrap.append(insightButton);
    summary.append(insightWrap);

    return summary;
}

function createRequestGroup(groupId, records, editable) {
    const group = el(
        "article",
        editable
            ? "request-group management-group"
            : "request-group readonly-group"
    );

    const info = companies.find(
        item => item.groupId === groupId
    ) || {};

    const company = el("div", "company-panel reference-company-panel");

    company.append(
        field("Company Name", info.company || "Not configured"),
        field("Registration number", info.registration || "Not configured"),
        field("TIN", info.tin || "Not configured"),
        createActionField(groupId)
    );

    if (editable) {
        const companyActions = el("div", "company-actions");
        companyActions.append(
            button(
                "Edit Company Information",
                "company-edit-btn",
                () => {
                    companyEditor.hidden = !companyEditor.hidden;

                    if (!companyEditor.hidden) {
                        companyEditor.elements.company.focus();
                    }
                }
            )
        );
        company.append(companyActions);
    }

    let companyEditor = null;

    if (editable) {
        companyEditor = createCompanyEditor(groupId, info);
    }

    const details = el("div", "applicants request-applicants");
    details.hidden = false;

    if (!records.length) {
        details.append(
            el("div", "empty", "No applicants in this request group.")
        );
    }

    records.forEach(applicant => {
        details.append(
            editable
                ? createApplicantRow(applicant)
                : createReadOnlyRow(applicant)
        );
    });

    group.append(company);

    if (editable && companyEditor) {
        group.append(companyEditor);
    }

    group.append(
        createReferenceSummary(
            groupId,
            records,
            info,
            editable,
            details
        )
    );

    if (editable) {
        group.append(createApplicantForm(groupId));
    }

    group.append(details);

    return group;
}

function render() {
    list.replaceChildren();
    managementList.replaceChildren();

    const groups = new Map();

    applicants.forEach(applicant => {
        const groupId = applicant.requestGroupId || DEFAULT_GROUP;

        if (!groups.has(groupId)) {
            groups.set(groupId, []);
        }

        groups.get(groupId).push(applicant);
    });

    companies.forEach(company => {
        if (!groups.has(company.groupId)) {
            groups.set(company.groupId, []);
        }
    });

    if (!groups.size) {
        groups.set(DEFAULT_GROUP, []);
    }

    groups.forEach((records, groupId) => {
        list.append(
            createRequestGroup(groupId, records, false)
        );

        managementList.append(
            createRequestGroup(groupId, records, true)
        );
    });
}

document.querySelectorAll("[data-page]").forEach(btn => {
    btn.addEventListener("click", () => {
        showPage(btn.dataset.page);
    });
});

document.querySelectorAll("[data-go]").forEach(btn => {
    btn.addEventListener("click", () => {
        showPage(btn.dataset.go);
    });
});

for (const key of ["company", "registration", "tin", "basis"]) {

    const input = form.elements[key];

    if (input) {
        input.disabled = true;
        const label = input.closest("label");
        if (label) label.hidden = true;
    }
}

const formTitle = form.querySelector("h2");

if (formTitle) {
    formTitle.textContent = "New Internal Applicant";
}

const submitButton = form.querySelector('[type="submit"]');

if (submitButton) {
    submitButton.textContent = "Save Applicant";
}

form.addEventListener("submit", async event => {

    event.preventDefault();

    const name = form.elements.applicant.value.trim();

    if (!name) return;

    const saved = await perform(
        () => request(API, "POST", {
            name,
            requestGroupId: selectedGroup,
            visa: "Not submitted",
            status: "Local draft"
        }),
        "Applicant saved to MongoDB."
    );

    if (saved) {
        form.reset();
        showPage("requests");
    }
});

document.querySelector("#top-button")
    .addEventListener("click", () => {
        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });
    });

const header = document.querySelector(".site-header");

function adjustHeaderHeight() {
    if (!header || !header.offsetHeight) return;

    document.documentElement.style.setProperty(
        "--header-height",
        `${header.offsetHeight}px`
    );
}

window.addEventListener("resize", adjustHeaderHeight);

if (header && "ResizeObserver" in window) {
    new ResizeObserver(adjustHeaderHeight).observe(header);
}

adjustHeaderHeight();

notify("Loading applicants from MongoDB...");

loadApplicants()
    .then(() => notify("Connected to MongoDB through API."))
    .catch(error => notify(error.message));


function createCompanyEditor(groupId, info) {

    const editor = el("form", "company-editor");

    editor.hidden = true;

    editor.innerHTML = `
        <h3>Edit Company Information</h3>

        <label>
            Company Name
            <input
                type="text"
                name="company"
                maxlength="150"
                required
            >
        </label>

        <label>
            Registration Number
            <input
                type="text"
                name="registration"
                maxlength="100"
            >
        </label>

        <label>
            TIN
            <input
                type="text"
                name="tin"
                maxlength="100"
            >
        </label>

        <div class="company-form-actions">

            <button type="submit" class="primary">
                Save Company Information
            </button>

            <button type="button" class="secondary company-cancel">
                Cancel
            </button>

        </div>
    `;

    editor.elements.company.value = info.company || "";
    editor.elements.registration.value = info.registration || "";
    editor.elements.tin.value = info.tin || "";

    editor.querySelector(".company-cancel")
        .addEventListener("click", () => {

            editor.elements.company.value = info.company || "";
            editor.elements.registration.value = info.registration || "";
            editor.elements.tin.value = info.tin || "";

            editor.hidden = true;

        });

    editor.addEventListener("submit", async event => {

        event.preventDefault();

        const data = {
            company: editor.elements.company.value.trim(),
            registration: editor.elements.registration.value.trim(),
            tin: editor.elements.tin.value.trim()
        };

        if (!data.company) return;

        await perform(

            () => request(
                "/api/companies/" + encodeURIComponent(groupId),
                "PUT",
                data
            ),

            "Company information saved to MongoDB."

        );

    });

    return editor;
}
