/***********************************************************************
* retro-1130/webUI PanelButton.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for large panel buttons. The button will
* subtly highlight when it is clicked and released. The click event can
* be captured either by calling this.addEventListener or by registering
* an event handler that captures events on the DOM element.
************************************************************************
* 2026-11-28  P.Kimpel
*   Original version, from retro-1620 PanelButton.js.
***********************************************************************/

export {PanelButton}

class PanelButton {

    constructor(doc, id, downClass) {
        /* Parameters:
            doc         the DOM document object for the window.
            id          the DOM id for the button object.
            downClass   CSS class name for the button in its clicked state (down) */

        this.buttonDownClass = downClass;   // css styling for an "on" button
        this.buttonDown = false;            // button is currently down
        this.boundSetButtonDown = this.setButtonDown.bind(this);
        this.boundSetButtonUp = this.setButtonUp.bind(this);
        this.boundCheckButtonDrag = this.checkButtonDrag.bind(this);

        // visible DOM element
        this.element = doc.getElementById(id);
        this.element.id = id;
        this.element.addEventListener("mousedown", this.boundSetButtonDown, false);
        this.element.addEventListener("mouseup", this.boundSetButtonUp, false);
        this.element.addEventListener("mouseout", this.boundCheckButtonDrag, false);
    }

    /**************************************/
    addEventListener(eventName, handler, options) {
        /* Sets an event handler on the button element */

        this.element.addEventListener(eventName, handler, options);
    }

    /**************************************/
    removeEventListener(eventName, handler, options) {
        /* Removes an event handler from the button element */

        this.element.removeEventListener(eventName, handler, options);
    }

    /**************************************/
    setButtonDown() {
        /* Sets the styling on the button to make it appear "down" */

        this.element.classList.add(this.buttonDownClass);
        this.buttonDown = true;
    }

    /**************************************/
    setButtonUp() {
        /* Removes the styling on the button that makes it appear "down" */

        this.element.classList.remove(this.buttonDownClass);
        this.buttonDown = false;
    }

    /**************************************/
    checkButtonDrag() {
        /* Handler for the mouseout event. If the user moves the pointer outside
        the boundaries of the button while holding down the button and then
        releases it, the button will not get the mouseup event, and the click
        doesn't happen. We check whether we're halfway through a click, and if
        so, remove the button-down appearance */

        if (this.buttonDown) {
            this.setButtonUp();
        }
    }

} // class PanelButton
