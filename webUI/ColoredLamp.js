/***********************************************************************
* retro-1130/webUI ColoredLamp.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for larger, colored lamp panel objects.
************************************************************************
* 2026-11-28  P.Kimpel
*   Original version, from retro-1620 ColoredLamp.js.
***********************************************************************/

export {ColoredLamp}

class ColoredLamp {

    // Static class properties

    static lampLevels = 6;
    static blinkRate = 500;             // ms

    // Instance variables

    state = 0;                          // current lamp state, 0=off
    blinking = false;                   // true when blinking
    blinkToken = 0;                     // setInterval token for blinking

    constructor(doc, id, onClass) {
        /* Parameters:
            doc         the DOM document object for the window.
            id          the DOM id for the lamp object.
            onClass     CSS class name supplying the color of the lamp when it is fully lit */

        this.litClass = onClass;

        // visible DOM element
        this.element = doc.getElementById(id);

        this.boundToggleBlink = this.toggleBlink.bind(this);
    }

    /**************************************/
    addEventListener(eventName, handler, useCapture) {
        /* Sets an event handler whenever the image element is clicked */

        this.element.addEventListener(eventName, handler, useCapture);
    }

    /**************************************/
    set(state) {
        /* Changes the visible state of the lamp according to the value of "state", 0-1 */
        const newState = Math.max(Math.min(Math.round(state + 0.4999), 1), 0);

        if (this.blinking) {
            this.blink(false);
        }

        if (this.state != newState) {       // the state has changed
            this.state = newState;
            if (newState) {
                this.element.classList.add(this.litClass);
            } else {
                this.element.classList.remove(this.litClass);
            }
        }
    }

    /**************************************/
    flip() {
        /* Complements the visible state of the lamp */

        this.set(1 - this.state);
    }

    /**************************************/
    blink(onOff) {
        /* Turns lamp blinking on or off */

        if (onOff && !this.blinking) {
            this.blinking = true;
            this.blinkState = false;
            this.blinkToken = setInterval(this.boundToggleBlink, ColoredLamp.blinkRate);
        } else if (!onOff && this.blinking) {
            this.blinking = false;
            clearInterval(this.blinkToken);
            this.blinkToken = 0;
            this.element.className = this.levelClass[this.state];
        }
    }

    /**************************************/
    toggleBlink() {
        /* Toggles the state of the lamp when blinking */

        this.blinkState = !this.blinkState;
        if (this.blinkState) {
            this.element.className = this.litClass;
        } else {
            this.element.className = this.lampClass;
        }
    }

} // class ColoredLamp
