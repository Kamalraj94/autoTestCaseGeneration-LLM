import dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import cors from 'cors';
import axios from 'axios';
import XLSX from 'xlsx';

const app = express();
const PORT = process.env.PORT || 5000;

// --- Helper Functions ---

// 1. Creates the Basic Auth header value (email:token encoded in Base64)
function createBasicAuthHeader(email, token) {
    const credentials = `${email}:${token}`;
    const base64Credentials = Buffer.from(credentials).toString('base64');
    return `Basic ${base64Credentials}`;
}

// 2. Fetches the Jira issue details using the full URL
async function fetchJiraStory(fullUrl) {
    const email = process.env.JIRA_DEFAULT_EMAIL;
    const apiToken = process.env.JIRA_DEFAULT_TOKEN;
    const urlParts = fullUrl.split('/');
    const issueKey = urlParts[urlParts.length - 1] || 'N/A';
    const headers = {
        'Authorization': createBasicAuthHeader(email, apiToken),
        'Accept': 'application/json'
    };
    console.log(`[JIRA] Attempting to fetch issue: ${issueKey} from URL: ${fullUrl}`);
    try {
        const response = await axios.get(fullUrl, { headers });
        const issueData = response.data;
        const summary = issueData.fields.summary || 'No Summary Provided';
        let description = issueData.fields.description || 'No Description Provided';
        description = description || 'No Description Provided';

        console.log(`[JIRA] Extracted Summary: ${summary}`);
        console.log(`[JIRA] Extracted Description (first 100 chars): ${description.substring(0, 200).replace(/\n/g, ' ')}...`);
        const userStoryText = (
            `JIRA ISSUE KEY: ${issueKey}\n\n` +
            `SUMMARY: ${summary}\n\n` +
            `DESCRIPTION:\n${description}`
        );


        return { storyText: userStoryText, jiraError: null };

    } catch (error) {
        // Handle API errors (4xx, 5xx, or network errors)
        const status = error.response ? error.response.status : 'N/A';
        let errorMessage = `Failed to fetch issue ${issueKey}. Status: ${status}.`;

        if (status === 401) {
            errorMessage += " JIRA AUTH FAILED: Check email or API Token permissions.";
        } else if (status === 404) {
            errorMessage += " JIRA ISSUE NOT FOUND: The issue key in the URL might be wrong or inaccessible.";
        }

        return { storyText: null, jiraError: errorMessage };

    }
}


// --- Middleware Setup ---

app.use(cors());
app.use(express.json());

app.get('/', (res) => {
    res.send('Jira AI Test Case Generator Backend is running!');
});

// --- Helper Function for LLM Generation ---

async function generateTestCases(userStoryText) {
    const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
    const apiKey = process.env.AZURE_OPENAI_KEY;
    const deploymentName = process.env.AZURE_OPENAI_DEPLOYMENT; // very important
    const apiVersion = "2023-05-15";
    if (!endpoint || !apiKey || !deploymentName) {
        return {
            testCases: null,
            llmError: "Azure OpenAI configuration missing (endpoint / key / deployment)."
        };
    }
    const systemPrompt = (
        "You are an expert Quality Assurance (QA) engineer specializing in Black Box testing. " +
        "Generate a JSON array of test cases for the given Jira User Story (Summary + Description). " +
        "Include Positive, Negative, and Edge cases where relevant. " +
        "Return AT MOST 5 test cases. " +
        "Each object MUST have keys exactly: 'ID', 'Description', 'Pre-conditions', 'Expected Result'. " +
        "Do not include any prose, explanations, or markdown fences; return ONLY the raw JSON array."
    );

    console.log(`[LLM] Using Azure OpenAI deployment: ${deploymentName}`);
    console.log(`[LLM] User Story (first 200 chars): ${userStoryText.substring(0, 200).replace(/\n/g, " ")}...`);

    const url =
        `${endpoint}/openai/deployments/${deploymentName}/chat/completions` +
        `?api-version=${apiVersion}`;

    const body = {
        messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userStoryText }
        ],
        temperature: 0.3
    };

    try {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "api-key": apiKey,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(body)
        });

        const data = await response.json();


        if (response.status !== 200) {
            return {
                status: "ERROR",
                message: "Azure OpenAI call failed",
                test_cases: null
            };
        }


        const testCases = data.choices?.[0]?.message?.content;

        const reviewResult = reviewGeneratedTestCases(testCases);

        if (!reviewResult.approved) {
            return {
                status: "ERROR",
                message: `Review failed: ${reviewResult.issues.join("; ")}`,
                test_cases: null

            };
        } else {
            return {
                status: "SUCCESS",
                message: "Review completed successfully",
                test_cases: testCases
            };
        }

    } catch (error) {
        return {
            status: "ERROR",
            message: error.message,
            test_cases: null
        };
    }
}

function reviewGeneratedTestCases(testCases) {
    let parsed;
    const issues = [];

    // 1. JSON validation
    try {
        parsed = JSON.parse(testCases);
    } catch {
        return { approved: false, issues: ["LLM output is not valid JSON"] };
    }

    // 2. Must be array
    if (!Array.isArray(parsed)) {
        return { approved: false, issues: ["LLM output is not a JSON array"] };
    }

    // 3. Count check
    if (parsed.length === 0) {
        issues.push("No test cases generated");
    }

    if (parsed.length > 5) {
        issues.push("More than 5 test cases generated");
    }

    // 4. Schema validation
    const requiredFields = ["ID", "Description", "Pre-conditions", "Expected Result"];

    parsed.forEach((tc, index) => {
        requiredFields.forEach(field => {
            if (!tc[field] || typeof tc[field] !== "string" || tc[field].trim() === "") {
                issues.push(`Test case ${index + 1} missing or empty field: ${field}`);
            }
        });
    });

    return {
        approved: issues.length === 0,
        issues
    };
}


// --- CORE API ROUTE: /generate ---

app.post('/generate', async (req, res) => {

    const { jira_links } = req.body;

    // Basic validation
    if (!jira_links) {
        return res.status(400).json({
            error: "Missing required fields. Please ensure all * fields are provided."
        });
    }

    const linksArray = jira_links.split(',').map(link => link.trim()).filter(link => link.length > 0);
    const results = {};

    // 2. Start Processing Links
    for (const fullUrl of linksArray) {

        // --- A. Fetch User Story from JIRA ---
        const { storyText, jiraError } = await fetchJiraStory(fullUrl);

        if (jiraError) {
            results[fullUrl] = { error: jiraError };
            continue;
        }

        // --- B. Generate Test Cases via LLM ⭐️ NEW LOGIC HERE ⭐️ ---
        const result = await generateTestCases(storyText);

        if (result.status === "ERROR") {
            results[fullUrl] = {
                status: "ERROR",
                message: result.message,
                story_fetched: storyText
            };
        }
        else {
            // Record the successful test cases
            results[fullUrl] = {
                status: result.status,
                message: result.message,
                test_cases: result.test_cases,
                story_fetched: storyText
            };
        }
    }
    // Final return of the processing status
    return res.status(200).json(results);
});

app.post('/download-excel', (req, res) => {
    const { data } = req.body;

    // DEBUG: Check if data is actually reaching the backend
    console.log("Data received for Excel:", data);

    if (!data || data.length === 0) {
        return res.status(400).json({ error: "No data provided" });
    }

    try {
        const workbook = XLSX.utils.book_new();
        const worksheet = XLSX.utils.json_to_sheet(data);
        XLSX.utils.book_append_sheet(workbook, worksheet, "Test Cases");

        // Use 'buffer' type for Express res.send
        const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="TestCases.xlsx"');

        return res.send(buffer);
    } catch (error) {
        console.error("Excel Error:", error);
        res.status(500).send("Error generating file");
    }
});


// --- Start Server ---

app.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`Hit the POST endpoint: http://localhost:${PORT}/generate`);
});