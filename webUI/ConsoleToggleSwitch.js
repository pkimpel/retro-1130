/***********************************************************************
* retro-1130/webUI ConsoleToggleSwitch.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for a two-position toggle switch object.
************************************************************************
* 2026-12-04  P.Kimpel
*   Original version, from SimpleToggleSwitch.js.
***********************************************************************/

export {ConsoleToggleSwitch};

class ConsoleToggleSwitch {

    // Static class properties

    static boxClass = "consoleToggleSwitch";
    static slotClass = "consoleToggleSwitchSlot";
    static toggleClass = "consoleToggleSwitchToggle";
    static toggleOnClass = "consoleToggleSwitchOn";
    static captionClass = "consoleToggleCaption";
    static topCaptionClass = "consoleToggleTopCaption";
    static bottomCaptionClass = "consoleToggleBottomCaption";

    constructor(doc, id, caption="", topCaption="", bottomCaption="") {
        /* Parameters:
            doc         the DOM object.
            id          the DOM id for the lamp object.
            caption     toggle element primary caption.
            topCaption  optional toggle element top caption.
            bottomCaption optional toggle element bottom caption */

        this.state = 0;                     // current switch state, 0=off
        this.boundFlip = this.flip.bind(this);

        // visible DOM element
        this.element = doc.getElementById(id);
        this.element.classList.add(ConsoleToggleSwitch.boxClass);
        this.element.textContent = "";

        let e = doc.createElement("div");
        e.className = ConsoleToggleSwitch.slotClass;
        this.element.appendChild(e);

        this.toggle = doc.createElement("div");
        this.toggle.className = ConsoleToggleSwitch.toggleClass;
        this.element.appendChild(this.toggle);

        this.caption = doc.createElement("div");
        this.caption.className = ConsoleToggleSwitch.captionClass;
        this.caption.textContent = caption;
        this.toggle.appendChild(this.caption);

        if (topCaption) {
            e = doc.createElement("div");
            e.className = ConsoleToggleSwitch.topCaptionClass;
            e.textContent = topCaption;
            this.toggle.appendChild(e);
        }

        if (bottomCaption) {
            e = doc.createElement("div");
            e.className = ConsoleToggleSwitch.bottomCaptionClass;
            e.textContent = bottomCaption;
            this.toggle.appendChild(e);
        }

        this.element.addEventListener("click", this.boundFlip);
        this.set(0);
    }

    /**************************************/
    removeClickEvent() {
        /* Removes the intrinsic click event handler from the image element */

        this.element.removeEventListener("click", this.boundFlip);
    }

    /**************************************/
    addEventListener(eventName, handler, options) {
        /* Sets an event handler on the image element */

        this.element.addEventListener(eventName, handler, options);
    }

    /**************************************/
    removeEventListener(eventName, handler, options) {
        /* Removes an event handler from the image element */

        this.element.removeEventListener(eventName, handler, options);
    }

    /**************************************/
    set(state) {
        /* Changes the visible state of the switch according to the low-order
        bit of "state" */
        let newState = state ? 1 : 0;

        if (this.state ^ newState) {         // the state has changed
            this.state = newState;
            if (newState) {
                this.toggle.classList.add(ConsoleToggleSwitch.toggleOnClass);
            } else {
                this.toggle.classList.remove(ConsoleToggleSwitch.toggleOnClass);
            }
        }
    }

    /**************************************/
    flip() {
        /* Complements the visible state of the switch */

        this.set(1 - this.state);
    }

} // class ConsoleToggleSwitch
