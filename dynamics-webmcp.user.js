// ==UserScript==
// @name         Dynamics 365 WebMCP Tool Injector
// @namespace    http://tampermonkey.net/
// @version      2.0
// @description  Injects WebMCP tools using the Xrm Client API for Dynamics 365
// @author       You
// @match        https://org41df0750.crm4.dynamics.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=dynamics.com
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // Skip if running inside an iframe (only run in the top-level window)
    if (window !== window.top) return;

    console.log('WebMCP: Running userscript on', window.location.href);

    if (!('modelContext' in navigator)) {
        console.warn('WebMCP is not available in this browser.');
        return;
    }

    const registeredFields = new Set();
    let toolsRegistered = false;

    function getXrm() {
        // Xrm can live on the top window or inside an iframe
        if (window.Xrm && window.Xrm.Page) return window.Xrm;
        const iframes = document.querySelectorAll('iframe');
        for (const iframe of iframes) {
            try {
                const iframeXrm = iframe.contentWindow?.Xrm;
                if (iframeXrm && iframeXrm.Page) return iframeXrm;
            } catch (e) { /* cross-origin, skip */ }
        }
        return null;
    }

    function registerTools() {
        const Xrm = getXrm();
        if (!Xrm || !Xrm.Page || !Xrm.Page.data) {
            console.log('WebMCP: Xrm.Page.data not available yet, waiting...');
            return;
        }

        const entityName = Xrm.Page.data.entity.getEntityName();
        const recordId = Xrm.Page.data.entity.getId();
        console.log(`WebMCP: Found entity "${entityName}", record: ${recordId}`);

        const attributes = Xrm.Page.data.entity.attributes.getAll();
        console.log(`WebMCP: Found ${attributes.length} attributes on the form.`);

        let totalRegistered = 0;

        // Register read/write tools for each attribute
        attributes.forEach((attr) => {
            const fieldName = attr.getName();
            const fieldType = attr.getAttributeType();

            if (registeredFields.has(fieldName)) return;
            registeredFields.add(fieldName);

            // --- Fill tool ---
            const fillToolName = `fill_${fieldName}`;
            try {
                navigator.modelContext.registerTool({
                    name: fillToolName,
                    description: `Sets the value of the "${fieldName}" field (type: ${fieldType}) on the ${entityName} form`,
                    inputSchema: buildInputSchema(fieldType),
                    execute: async (inputs) => {
                        try {
                            const parsed = parseValue(inputs.value, fieldType);
                            attr.setValue(parsed);
                            attr.fireOnChange();
                            return { field: fieldName, value: parsed, dirty: attr.getIsDirty(), success: true };
                        } catch (err) {
                            return { field: fieldName, error: err.message, success: false };
                        }
                    }
                });
                totalRegistered++;
            } catch (err) {
                console.error(`WebMCP: FAILED to register "${fillToolName}":`, err);
            }

            // --- Read tool ---
            const readToolName = `read_${fieldName}`;
            try {
                navigator.modelContext.registerTool({
                    name: readToolName,
                    description: `Reads the current value of the "${fieldName}" field (type: ${fieldType}) on the ${entityName} form`,
                    inputSchema: { type: 'object', properties: {}, required: [] },
                    execute: async () => {
                        const val = attr.getValue();
                        return {
                            field: fieldName,
                            type: fieldType,
                            value: val,
                            dirty: attr.getIsDirty(),
                            requiredLevel: attr.getRequiredLevel()
                        };
                    }
                });
                totalRegistered++;
            } catch (err) {
                console.error(`WebMCP: FAILED to register "${readToolName}":`, err);
            }
        });

        // --- Save record tool ---
        if (!registeredFields.has('__save__')) {
            registeredFields.add('__save__');
            try {
                navigator.modelContext.registerTool({
                    name: 'save_record',
                    description: `Saves the current ${entityName} record in Dynamics 365`,
                    inputSchema: { type: 'object', properties: {}, required: [] },
                    execute: async () => {
                        try {
                            await Xrm.Page.data.entity.save();
                            return { success: true, message: 'Record saved successfully.' };
                        } catch (err) {
                            return { success: false, error: err.message };
                        }
                    }
                });
                totalRegistered++;
            } catch (err) {
                console.error('WebMCP: FAILED to register "save_record":', err);
            }
        }

        // --- Read all fields tool ---
        if (!registeredFields.has('__read_all__')) {
            registeredFields.add('__read_all__');
            try {
                navigator.modelContext.registerTool({
                    name: 'read_all_fields',
                    description: `Reads all field values from the current ${entityName} form`,
                    inputSchema: { type: 'object', properties: {}, required: [] },
                    execute: async () => {
                        const result = {};
                        Xrm.Page.data.entity.attributes.forEach((a) => {
                            result[a.getName()] = {
                                value: a.getValue(),
                                type: a.getAttributeType(),
                                dirty: a.getIsDirty(),
                                requiredLevel: a.getRequiredLevel()
                            };
                        });
                        return { entity: entityName, recordId: recordId, fields: result };
                    }
                });
                totalRegistered++;
            } catch (err) {
                console.error('WebMCP: FAILED to register "read_all_fields":', err);
            }
        }

        // --- Get form info tool ---
        if (!registeredFields.has('__form_info__')) {
            registeredFields.add('__form_info__');
            try {
                navigator.modelContext.registerTool({
                    name: 'get_form_info',
                    description: `Gets metadata about the current Dynamics 365 form (entity name, record ID, dirty state, available fields)`,
                    inputSchema: { type: 'object', properties: {}, required: [] },
                    execute: async () => {
                        const fields = Xrm.Page.data.entity.attributes.getAll().map((a) => ({
                            name: a.getName(),
                            type: a.getAttributeType(),
                            requiredLevel: a.getRequiredLevel()
                        }));
                        return {
                            entity: entityName,
                            recordId: recordId,
                            isDirty: Xrm.Page.data.entity.getIsDirty(),
                            formType: Xrm.Page.ui.getFormType(),
                            fields: fields
                        };
                    }
                });
                totalRegistered++;
            } catch (err) {
                console.error('WebMCP: FAILED to register "get_form_info":', err);
            }
        }

        if (totalRegistered > 0) {
            toolsRegistered = true;
            console.log(`WebMCP: Done. Registered ${totalRegistered} tools for ${entityName}.`);
        }
    }

    function buildInputSchema(fieldType) {
        switch (fieldType) {
            case 'boolean':
                return {
                    type: 'object',
                    properties: {
                        value: { type: 'boolean', description: 'true or false' }
                    },
                    required: ['value']
                };
            case 'integer':
            case 'double':
            case 'decimal':
            case 'money':
                return {
                    type: 'object',
                    properties: {
                        value: { type: 'number', description: `Numeric value (${fieldType})` }
                    },
                    required: ['value']
                };
            case 'optionset':
                return {
                    type: 'object',
                    properties: {
                        value: { type: 'number', description: 'Option set integer value' }
                    },
                    required: ['value']
                };
            case 'datetime':
                return {
                    type: 'object',
                    properties: {
                        value: { type: 'string', description: 'Date/time string (e.g. "2026-02-18T12:00:00Z")' }
                    },
                    required: ['value']
                };
            default:
                return {
                    type: 'object',
                    properties: {
                        value: { type: 'string', description: 'The text value to set' }
                    },
                    required: ['value']
                };
        }
    }

    function parseValue(value, fieldType) {
        switch (fieldType) {
            case 'boolean':
                if (typeof value === 'boolean') return value;
                return value === 'true' || value === '1';
            case 'integer':
                return parseInt(value, 10);
            case 'double':
            case 'decimal':
            case 'money':
                return parseFloat(value);
            case 'optionset':
                return parseInt(value, 10);
            case 'datetime':
                return new Date(value);
            default:
                return String(value);
        }
    }

    // Poll for Xrm availability, then use MutationObserver for subsequent changes
    let attempts = 0;
    const maxAttempts = 30;
    const pollInterval = setInterval(() => {
        attempts++;
        if (toolsRegistered) {
            clearInterval(pollInterval);
            console.log('WebMCP: Tools registered, polling stopped.');
            return;
        }
        if (attempts > maxAttempts) {
            clearInterval(pollInterval);
            console.warn(`WebMCP: Gave up after ${maxAttempts} attempts. Xrm.Page not found.`);
            return;
        }
        console.log(`WebMCP: Polling for Xrm.Page... (attempt ${attempts}/${maxAttempts})`);
        registerTools();
    }, 2000);

    console.log('WebMCP: Polling started, waiting for Xrm.Page...');
})();
