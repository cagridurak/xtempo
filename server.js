require("dotenv").config()
const express = require("express")
const axios = require("axios")
const cors = require("cors")
const path = require("path")

const app = express()
const PORT = process.env.PORT || 3000

// Middleware
app.use(cors())
app.use(express.json())
app.use(express.static("public"))

// Jira Configuration
const JIRA_URL = process.env.JIRA_URL
const JIRA_AUTH = Buffer.from(
  `${process.env.JIRA_USERNAME}:${process.env.JIRA_PASSWORD}`
).toString("base64")

// Helper function to make Jira API requests
const normalizeTimeSpent = (value) => {
  if (typeof value !== "string") return ""
  return value.trim().toLowerCase()
}

async function jiraRequest(method, endpoint, data = null) {
  try {
    const config = {
      method,
      url: `${JIRA_URL}${endpoint}`,
      headers: {
        Authorization: `Basic ${JIRA_AUTH}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    }

    if (data) {
      config.data = data
    }

    const response = await axios(config)
    return response.data
  } catch (error) {
    console.log(error)

    console.error("Jira API Error:", error.response?.data || error.message)
    throw error
  }
}

// Get app config (Jira URL)
app.get("/api/config", (req, res) => {
  res.json({
    jiraUrl: process.env.JIRA_URL || "",
  })
})

// Test Jira connection
app.post("/api/auth/test", async (req, res) => {
  try {
    const userData = await jiraRequest("GET", "/rest/api/2/myself")
    res.json({
      success: true,
      user: {
        name: userData.displayName,
        email: userData.emailAddress,
        username: userData.name,
      },
    })
  } catch (error) {
    res.status(401).json({
      success: false,
      error: "Authentication failed",
      details: error.response?.data || error.message,
    })
  }
})

// Get current user
app.get("/api/user/current", async (req, res) => {
  try {
    const userData = await jiraRequest("GET", "/rest/api/2/myself")
    res.json({
      name: userData.displayName,
      email: userData.emailAddress,
      username: userData.name,
      avatarUrl: userData.avatarUrls?.["48x48"],
    })
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch user data" })
  }
})

// Search issues
app.get("/api/issues/search", async (req, res) => {
  try {
    const { q } = req.query

    // Build JQL query
    let jql = ""
    if (q) {
      // Search in summary, key, or description
      jql = `text ~ "${q}" OR key = "${q}" ORDER BY updated DESC`
    } else {
      // Return recent issues assigned to current user
      jql = "assignee = currentUser() ORDER BY updated DESC"
    }

    const searchResults = await jiraRequest(
      "GET",
      `/rest/api/2/search?jql=${encodeURIComponent(
        jql
      )}&maxResults=20&fields=summary,assignee,status,project`
    )

    const issues = searchResults.issues.map((issue) => ({
      key: issue.key,
      summary: issue.fields.summary,
      status: issue.fields.status.name,
      project: issue.fields.project.name,
      projectKey: issue.fields.project.key,
    }))

    res.json({ issues })
  } catch (error) {
    res.status(500).json({ error: "Failed to search issues" })
  }
})

// Search issues with JQL
app.get("/api/issues/jql", async (req, res) => {
  try {
    const { jql } = req.query

    if (!jql) {
      return res.status(400).json({ error: "JQL query is required" })
    }

    const searchResults = await jiraRequest(
      "GET",
      `/rest/api/2/search?jql=${encodeURIComponent(
        jql
      )}&maxResults=50&fields=summary,assignee,status,project,worklog`
    )

    // Process each issue to include assignee and worklog hours
    const issues = await Promise.all(
      searchResults.issues.map(async (issue) => {
        // Get assignee information
        const assignee = issue.fields.assignee
          ? {
            name: issue.fields.assignee.displayName,
            avatarUrl: issue.fields.assignee.avatarUrls?.["48x48"] || "",
          }
          : null

        // Get total worklog hours
        let totalHours = 0
        try {
          const worklogData = await jiraRequest(
            "GET",
            `/rest/api/2/issue/${issue.key}/worklog`
          )
          const totalSeconds = (worklogData.worklogs || []).reduce((sum, wl) => sum + (wl.timeSpentSeconds || 0), 0)
          totalHours = totalSeconds / 3600 // Convert to hours
        } catch (error) {
          console.warn(`Failed to fetch worklog hours for ${issue.key}:`, error.message)
          // Continue with 0 hours
        }

        return {
          key: issue.key,
          summary: issue.fields.summary,
          status: issue.fields.status.name,
          project: issue.fields.project.name,
          projectKey: issue.fields.project.key,
          assignee,
          totalHours,
        }
      })
    )

    res.json({ issues, total: searchResults.total })
  } catch (error) {
    console.error("JQL search error:", error.response?.data || error.message)
    res.status(500).json({
      error: "JQL sorgusu başarısız",
      details: error.response?.data?.errorMessages || [error.message],
    })
  }
})

// Get worklogs for a date range
app.get("/api/worklogs", async (req, res) => {
  try {
    const { startDate, endDate } = req.query

    // Default to current week if no dates provided
    const start = startDate || getMonday(new Date()).toISOString().split("T")[0]
    const end = endDate || getSunday(new Date()).toISOString().split("T")[0]

    // Get issues updated in the date range with worklogs
    const jql = `worklogDate >= "${start}" AND worklogDate <= "${end}" AND worklogAuthor = currentUser() ORDER BY updated DESC`

    const searchResults = await jiraRequest(
      "GET",
      `/rest/api/2/search?jql=${encodeURIComponent(
        jql
      )}&maxResults=100&fields=summary,project,worklog`
    )

    const worklogs = []

    // Process each issue
    for (const issue of searchResults.issues) {
      // Get detailed worklogs for this issue
      const worklogData = await jiraRequest(
        "GET",
        `/rest/api/2/issue/${issue.key}/worklog`
      )

      // Filter worklogs by current user and date range
      const userWorklogs = worklogData.worklogs.filter((wl) => {
        const worklogDate = wl.started.split("T")[0]
        return (
          worklogDate >= start &&
          worklogDate <= end &&
          wl.author.name === process.env.JIRA_USERNAME
        )
      })

      userWorklogs.forEach((wl) => {
        worklogs.push({
          id: wl.id,
          issueKey: issue.key,
          issueSummary: issue.fields.summary,
          projectName: issue.fields.project.name,
          projectKey: issue.fields.project.key,
          timeSpent: wl.timeSpent,
          timeSpentSeconds: wl.timeSpentSeconds,
          comment: wl.comment || "",
          started: wl.started,
          date: wl.started.split("T")[0],
          author: wl.author.displayName,
        })
      })
    }

    // Sort by date
    worklogs.sort((a, b) => new Date(b.started) - new Date(a.started))

    res.json({ worklogs })
  } catch (error) {
    console.error("Error fetching worklogs:", error)
    res.status(500).json({ error: "Failed to fetch worklogs" })
  }
})

// Get worklogs for a specific issue
app.get("/api/worklogs/issue/:issueKey", async (req, res) => {
  try {
    const { issueKey } = req.params

    const worklogData = await jiraRequest(
      "GET",
      `/rest/api/2/issue/${issueKey}/worklog`
    )

    const worklogs = worklogData.worklogs.map((wl) => ({
      id: wl.id,
      issueKey,
      timeSpent: wl.timeSpent,
      timeSpentSeconds: wl.timeSpentSeconds,
      comment: wl.comment || "",
      started: wl.started,
      date: wl.started.split("T")[0],
      author: wl.author.displayName,
    }))

    res.json({ worklogs })
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch worklogs for issue" })
  }
})

// Add new worklog
app.post("/api/worklogs", async (req, res) => {
  try {
    const { issueKey, timeSpent: rawTimeSpent, comment, started } = req.body

    if (!issueKey || !rawTimeSpent) {
      return res
        .status(400)
        .json({ error: "issueKey and timeSpent are required" })
    }

    // Normalize timeSpent (fixes "1H" -> "1h")
    const timeSpent = normalizeTimeSpent(rawTimeSpent)

    // Format date for Jira manually to ensure correct format: YYYY-MM-DDThh:mm:ss.000+0300
    const dateObj = new Date(started)
    if (isNaN(dateObj.getTime())) {
      return res.status(400).json({ error: "Geçersiz tarih formatı" })
    }

    // Manual formatting to ensure local time +0300 (Turkey)
    const pad = (num) => String(num).padStart(2, "0")
    const year = dateObj.getFullYear()
    const month = pad(dateObj.getMonth() + 1)
    const day = pad(dateObj.getDate())
    const hours = pad(dateObj.getHours())
    const minutes = pad(dateObj.getMinutes())
    const seconds = pad(dateObj.getSeconds())

    // Hardcoded +0300 for Turkey/Istanbul time as requested by user context
    const formattedStarted = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.000+0300`

    console.log("Sending worklog to Jira:", {
      issueKey,
      timeSpent,
      started: formattedStarted,
    })

    const result = await jiraRequest(
      "POST",
      `/rest/api/2/issue/${issueKey}/worklog`,
      {
        timeSpent,
        started: formattedStarted,
        comment: comment || "", // Ensure comment is at least empty string
      }
    )

    res.json({
      success: true,
      worklog: {
        id: result.id,
        issueKey,
        timeSpent: result.timeSpent,
        timeSpentSeconds: result.timeSpentSeconds,
        comment: result.comment || "",
        started: result.started,
        date: result.started.split("T")[0],
      },
    })
  } catch (error) {
    console.error("Add worklog error:", error.message)
    res.status(500).json({
      error: "Failed to add worklog",
      details: error.response?.data || error.message,
    })
  }
})

// Create bulk worklogs
app.post("/api/worklogs/bulk", async (req, res) => {
  try {
    const { dates, issueKey, timeSpent, comment } = req.body

    if (!dates || !Array.isArray(dates) || dates.length === 0) {
      return res.status(400).json({ error: "Dates array is required" })
    }

    if (!issueKey || !timeSpent) {
      return res.status(400).json({ error: "Issue key and time spent are required" })
    }

    const results = {
      succeeded: [],
      failed: []
    }

    // Process each date sequentially
    for (const date of dates) {
      try {
        // Create date object for noon on that date
        const dateObj = new Date(date + 'T12:00:00');

        // Manual formatting to ensure local time +0300 (Turkey)
        const pad = (num) => String(num).padStart(2, "0")
        const year = dateObj.getFullYear()
        const month = pad(dateObj.getMonth() + 1)
        const day = pad(dateObj.getDate())
        const hours = pad(dateObj.getHours())
        const minutes = pad(dateObj.getMinutes())
        const seconds = pad(dateObj.getSeconds())

        // Hardcoded +0300 for Turkey/Istanbul time
        const formattedStarted = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.000+0300`

        await jiraRequest("POST", `/rest/api/2/issue/${issueKey}/worklog`, {
          timeSpent,
          started: formattedStarted,
          comment: comment || ""
        })

        results.succeeded.push(date)
      } catch (error) {
        console.error(`Failed to log work for ${date}:`, error.message)
        results.failed.push({
          date,
          error: error.response?.data?.errorMessages?.[0] || error.message
        })
      }
    }
    res.json(results)
  } catch (error) {
    console.error("Bulk worklog error:", error.message)
    res.status(500).json({
      error: "Failed to create bulk worklogs",
      details: error.response?.data || error.message,
    })
  }
})

// Update worklog
app.put("/api/worklogs/:issueKey/:worklogId", async (req, res) => {
  try {
    const { issueKey, worklogId } = req.params
    const { timeSpent, comment, started } = req.body

    const worklogData = {}
    if (timeSpent) worklogData.timeSpent = timeSpent
    if (comment !== undefined) worklogData.comment = comment

    if (started) {
      // Format date for Jira manually to ensure correct format: YYYY-MM-DDThh:mm:ss.000+0300
      const dateObj = new Date(started + 'T12:00:00') // Set to noon to avoid timezone shifts affecting the day

      if (!isNaN(dateObj.getTime())) {
        const pad = (num) => String(num).padStart(2, "0")
        const year = dateObj.getFullYear()
        const month = pad(dateObj.getMonth() + 1)
        const day = pad(dateObj.getDate())
        const hours = pad(dateObj.getHours())
        const minutes = pad(dateObj.getMinutes())
        const seconds = pad(dateObj.getSeconds())

        // Hardcoded +0300 for Turkey/Istanbul time
        worklogData.started = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.000+0300`
      }
    }

    const result = await jiraRequest(
      "PUT",
      `/rest/api/2/issue/${issueKey}/worklog/${worklogId}`,
      worklogData
    )

    res.json({
      success: true,
      worklog: {
        id: result.id,
        issueKey,
        timeSpent: result.timeSpent,
        timeSpentSeconds: result.timeSpentSeconds,
        comment: result.comment || "",
        started: result.started,
        date: result.started.split("T")[0],
      },
    })
  } catch (error) {
    res.status(500).json({
      error: "Failed to update worklog",
      details: error.response?.data || error.message,
    })
  }
})

// Delete worklog
app.delete("/api/worklogs/:issueKey/:worklogId", async (req, res) => {
  try {
    const { issueKey, worklogId } = req.params

    await jiraRequest(
      "DELETE",
      `/rest/api/2/issue/${issueKey}/worklog/${worklogId}`
    )

    res.json({ success: true })
  } catch (error) {
    res.status(500).json({
      error: "Failed to delete worklog",
      details: error.response?.data || error.message,
    })
  }
})

// Helper functions
function getMonday(date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  return new Date(d.setDate(diff))
}

function getSunday(date) {
  const monday = getMonday(date)
  return new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000)
}

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Jira Tempo Alternative running on http://localhost:${PORT}`)
  console.log(`📊 Jira URL: ${JIRA_URL}`)
  console.log(`👤 User: ${process.env.JIRA_USERNAME}`)
})
