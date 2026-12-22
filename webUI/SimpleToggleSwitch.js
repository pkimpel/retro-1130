/***********************************************************************
* retro-1130/webUI SimpleToggleSwitch.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for a two-position toggle switch object.
************************************************************************
* 2026-11-29  P.Kimpel
*   Original version, from retro-1620 DiskDrive toggle switches.
***********************************************************************/

export {SimpleToggleSwitch};

class SimpleToggleSwitch {

    // Static class properties

    static outerClass = "outerToggleControl";
    static boxClass = "simpleToggleSwitch";
    static controlClass = "simpleToggleControl";
    static captionClass = "simpleToggleCaption";


    constructor(parent, doc, id, caption="") {
        /* Parameters:
            parent      the DOM container element for this switch object.
            doc         the DOM object.
            id          the DOM id for the lamp object
            caption     optional caption element */

        this.state = 0;                     // current switch state, 0=off
        this.boundFlip = this.flip.bind(this);

        // visible DOM element
        this.element = doc.createElement("div");
        this.element.id = id;
        this.element.className = SimpleToggleSwitch.outerClass;

        this.elementBox = doc.createElement("label");
        this.elementBox.className = SimpleToggleSwitch.boxClass;
        this.element.appendChild(this.elementBox);

        this.elementInput = doc.createElement("input");
        this.elementInput.id = `${id}_Input`;
        this.elementInput.type = "checkbox";
        this.elementBox.appendChild(this.elementInput);

        this.elementControl = doc.createElement("span");
        this.elementControl.className = SimpleToggleSwitch.controlClass;
        this.elementBox.appendChild(this.elementControl);

        this.elementCaption = null;
        if (caption.length) {
            this.setCaption(caption);
        }

        if (parent) {
            parent.appendChild(this.element);
        }

        this.element.addEventListener("click", this.boundFlip);
    }

    /**************************************/
    addEventListener(eventName, handler, options) {
        /* Sets an event handler on the image element */

        this.element.addEventListener(eventName, handler, options);
    }

    /**************************************/
    removeEventListener(eventName, handler, options) {
        /* Removess an event handler from the image element */

        this.element.removeEventListener(eventName, handler, options);
    }

    /**************************************/
    set(state) {
        /* Changes the visible state of the switch according to the low-order
        bit of "state" */
        let newState = state ? 1 : 0;

        this.state = newState;
        this.elementInput.checked = newState != 0;
    }

    /**************************************/
    flip(ev) {
        /* Complements the visible state of the switch */

        if (ev.target.tagName == "INPUT") {
            this.state = this.elementInput.checked ? 1 : 0;
        }
    }

    /**************************************/
    setCaption(caption, atBottom) {
        /* Establishes an optional caption for single switch.
        Returns the caption element */

        if (this.elementCaption === null) {
            this.elementCaption = document.createElement("label");
            this.elementCaption.htmlFor = this.elementInput.id;
            this.elementCaption.className = SimpleToggleSwitch.captionClass;
            this.element.appendChild(this.elementCaption);
        }

        this.elementCaption.textContent = caption;
        return this.elementCaption;
    }

} // class SimpleToggleSwitch
