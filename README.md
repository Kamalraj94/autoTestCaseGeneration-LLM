# 🚀 Jira to Test Case Generator (AI-Powered)

An intelligent QA tool that fetches **Jira User Stories** and automatically generates comprehensive **Test Cases** using **LLM Models**. The tool allows for instant viewing and one-click **Excel (.xlsx)** export of the generated data.



---

## ✨ Features

- **Jira Integration**: Fetch story summaries and descriptions directly via Jira Issue Keys.
- **AI-Powered Generation**: Uses Gemini AI to create Positive, Negative, and Edge-case scenarios.
- **Structured Output**: Generates test cases in a clear, tabular format (ID, Description, Pre-conditions, Expected Results).
- **Excel Export**: Download generated test cases into a clean, formatted `.xlsx` file.
- **Connection Tester**: Built-in tool to verify your Jira API credentials before generating.

---

## 🛠️ Tech Stack

- **Frontend**: HTML5, CSS3, JavaScript (Fetch API, Blobs)
- **Backend**: Node.js, Express.js
- **AI Model**: Google Generative AI (Gemini 1.5 Flash)
- **Libraries**: 
  - `xlsx` (SheetJS) for Excel generation
  - `axios` for Jira API requests
  - `cors` & `dotenv` for environment management

---

## 🚀 Getting Started

### 1. Prerequisites
- **Node.js** (v18.0.0 or higher)
- A **Jira API Token** ([Get it here](https://id.atlassian.com/manage-profile/security/api-tokens))
- A **Gemini API Key** ([Get it here](https://aistudio.google.com/app/apikey))

### 2. Installation
Clone the repository and install dependencies:
```bash
git clone [https://github.com/your-username/jira-ai-test-gen.git](https://github.com/your-username/jira-ai-test-gen.git)
cd jira-ai-test-gen
npm install

PORT=5000
GEMINI_API_KEY=your_gemini_api_key_here


3. Environment Setup
Create a .env file in the root directory and add your keys:

Code snippet



4. Running the App
Start the backend server:

Bash

node server.js
Open your index.html file in any browser (or use a Live Server).

├── server.js            # Express backend with Gemini & Excel logic
├── index.html           # Frontend UI
├── script.js            # Frontend logic (Fetch & Blob handling)
├── styles.css           # UI Styling
├── .env                 # API Keys (Git ignored)
└── package.json         # Project dependencies