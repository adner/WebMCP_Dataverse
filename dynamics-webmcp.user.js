// ==UserScript==
// @name         Dynamics 365 WebMCP Tool Injector
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Injects WebMCP tools into Dynamics 365 form fields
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

    const registeredElements = new WeakSet();

    function getAllDocuments() {
        const docs = [document];
        try {
            const iframes = document.querySelectorAll('iframe');
            console.log(`WebMCP: Found ${iframes.length} iframes in top document.`);
            iframes.forEach((iframe, i) => {
                try {
                    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
                    if (iframeDoc) {
                        console.log(`WebMCP: iframe[${i}] accessible — src: ${iframe.src?.substring(0, 80)}`);
                        docs.push(iframeDoc);

                        // Check for nested iframes (Dynamics does this)
                        const nested = iframeDoc.querySelectorAll('iframe');
                        nested.forEach((nf, j) => {
                            try {
                                const nDoc = nf.contentDocument || nf.contentWindow?.document;
                                if (nDoc) {
                                    console.log(`WebMCP: nested iframe[${i}][${j}] accessible`);
                                    docs.push(nDoc);
                                }
                            } catch(e) {
                                console.log(`WebMCP: nested iframe[${i}][${j}] blocked (cross-origin)`);
                            }
                        });
                    }
                } catch (e) {
                    console.log(`WebMCP: iframe[${i}] blocked (cross-origin) — src: ${iframe.src?.substring(0, 80)}`);
                }
            });
        } catch (e) {
            console.log('WebMCP: Error accessing iframes:', e.message);
        }
        return docs;
    }

    function registerTools() {
        console.log('WebMCP: registerTools running...');

        const docs = getAllDocuments();
        console.log(`WebMCP: Searching across ${docs.length} document(s).`);

        let totalFound = 0;
        let totalRegistered = 0;

        docs.forEach((doc, docIndex) => {
            const inputs = doc.querySelectorAll('input[type="text"], textarea');
            console.log(`WebMCP: doc[${docIndex}] has ${inputs.length} text inputs/textareas.`);

            inputs.forEach((el, i) => {
                totalFound++;
                const label = el.getAttribute('aria-label') || el.name || el.id || `input_${i}`;
                console.log(`WebMCP: Found input — aria-label: "${el.getAttribute('aria-label')}", id: "${el.id?.substring(0, 40)}...", value: "${el.value}"`);

                if (registeredElements.has(el)) {
                    console.log(`WebMCP: Skipping (already registered): ${label}`);
                    return;
                }
                registeredElements.add(el);

                const toolName = 'fill_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').substring(0, 60);

                try {
                    navigator.modelContext.registerTool({
                        name: toolName,
                        description: `Fills the "${label}" input field with a value`,
                        inputSchema: {
                            type: 'object',
                            properties: {
                                value: { type: 'string', description: 'The text to enter' }
                            },
                            required: ['value']
                        },
                        execute: async ({ value }) => {
                            el.value = value;
                            el.dispatchEvent(new Event('input', { bubbles: true }));
                            el.dispatchEvent(new Event('change', { bubbles: true }));
                            return { filled: label, value, success: true };
                        }
                    });
                    totalRegistered++;
                    console.log(`WebMCP: Registered tool "${toolName}"`);
                } catch (err) {
                    console.error(`WebMCP: FAILED to register tool "${toolName}":`, err);
                }
            });
        });

        console.log(`WebMCP: Done. Found ${totalFound} inputs, registered ${totalRegistered} new tools.`);
    }

    // Debounce so rapid DOM changes don't fire registerTools hundreds of times
    let timeout;
    const observer = new MutationObserver(() => {
        clearTimeout(timeout);
        timeout = setTimeout(registerTools, 1000);
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Also run once immediately for anything already in the DOM
    registerTools();

    console.log('WebMCP: MutationObserver active.');
})();
