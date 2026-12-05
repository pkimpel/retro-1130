/***********************************************************************
* retro-1130/webUI PanelLamp.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for incandescent lamp panel objects.
* The lamp element is defined by the web page (usually in HTML) with a
* unique ID property. Positioning is the responsibility of the page.
* Objects of this class relate to the element through that ID property
* and serve to set the lamp intensity based on an underlying flip-flop
* object's average intensity value.
************************************************************************
* 2026-11-20  P.Kimpel
*   Original version, from retro-1620 GateLamp.js.
***********************************************************************/

export {PanelLamp};

class PanelLamp {

    // Static class properties

    static offClass = "";
    static litClass = "lampCellLit";
    static lampLevels = 6;
    static levelClass = [               // CSS class names for the lamp levels
                PanelLamp.offClass,
                PanelLamp.litClass + "1",
                PanelLamp.litClass + "2",
                PanelLamp.litClass + "3",
                PanelLamp.litClass + "4",
                PanelLamp.litClass + "5",
                PanelLamp.litClass];


    constructor(doc, id) {
        /* Parameters:
            doc         the DOM document for the window
            id          the DOM id for the lamp object */

        this.state = 0;                     // current lamp state, 0=off
        this.lastClass = PanelLamp.offClass;

        // visible DOM element
        this.element = doc.getElementById(id);
    }

    /**************************************/
    addEventListener(eventName, handler, useCapture) {
        /* Sets an event handler whenever the image element is clicked */

        this.element.addEventListener(eventName, handler, useCapture);
    }

    /**************************************/
    set(state) {
        /* Changes the visible state of the lamp according to the value of "state", 0-1 */
        const newState = Math.max(Math.min(Math.round(state*PanelLamp.lampLevels + 0.4999),
                                           PanelLamp.lampLevels), 0);

        if (this.state ^ newState) {         // the state has changed
            this.state = newState;
            if (this.lastClass.length) {
                this.element.classList.remove(this.lastClass);
            }

            const newClass = PanelLamp.levelClass[newState];
            this.element.classList.add(newClass);
            this.lastClass = newClass;
        }
    }

    /**************************************/
    flip() {
        /* Complements the visible state of the lamp */

        this.set(1 - this.state/PanelLamp.lampLevels);
    }

} // class PanelLamp
