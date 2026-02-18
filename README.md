# Dynamics 365 WebMCP Tool Injector

A Tampermonkey userscript that uses the [WebMCP](https://developer.chrome.com/blog/webmcp-epp) browser API to expose Dynamics 365 form fields as structured tools for AI agents.

Instead of scraping the DOM, this script uses the **Xrm Client API** to read and write field values, ensuring fields are properly marked as dirty and saved through the standard Dynamics 365 data layer.

## Prerequisites

- **Chrome 146+** with the "WebMCP for testing" flag enabled (`chrome://flags`) - this is [Chrome Canary](https://www.google.com/chrome/canary/) at the time of this writing.
- **Tampermonkey** browser extension
- Access to a Dynamics 365 environment

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/) in Chrome
2. Click the Tampermonkey icon and select **Create a new script...**
3. Paste the contents of `dynamics-webmcp.user.js`
4. Update the `@match` URL to your Dynamics 365 org domain
5. Save with Ctrl+S

## Registered Tools

### Per-field tools (auto-discovered from the form)

| Tool | Description |
|------|-------------|
| `fill_<fieldname>` | Sets a field value via `Xrm.Page.getAttribute().setValue()` and fires `onChange` |
| `read_<fieldname>` | Reads the current value, dirty state, and required level of a field |

### Global tools

| Tool | Description |
|------|-------------|
| `save_record` | Saves the current record via `Xrm.Page.data.entity.save()` |
| `read_all_fields` | Returns all field values, types, dirty states, and required levels |
| `get_form_info` | Returns entity name, record ID, form type, dirty state, and field metadata |

## Supported Field Types

The script handles type-aware parsing for:

- **String/Memo** - text values
- **Boolean** - true/false
- **Integer** - whole numbers
- **Double/Decimal/Money** - floating point numbers
- **OptionSet** - integer option values
- **DateTime** - ISO date strings (e.g. `2026-02-18T12:00:00Z`)

## How It Works

1. The script runs on page load and polls for `Xrm.Page` availability (Dynamics loads asynchronously)
2. Once the Xrm Client API is available, it enumerates all form attributes via `Xrm.Page.data.entity.attributes.getAll()`
3. For each attribute, it registers `fill_` and `read_` tools with `navigator.modelContext.registerTool()`
4. AI agents can discover and invoke these tools to interact with the form through structured JSON calls

## Entity Support

The script is entity-agnostic. It works on any Dynamics 365 entity form (Contact, Opportunity, Account, etc.) by dynamically discovering the entity type and fields at runtime.
