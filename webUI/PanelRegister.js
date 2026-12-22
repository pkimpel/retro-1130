/***********************************************************************
* retro-1130/webUI PanelRegister.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for arrays of PanelLamp objects as registers.
* Each bit of the underlying register object's value corresponds to one
* lamp in the UI. The visible DOM elements and their positioning are
* defined by the web page. Each lamp in the register must have a DOM id
* with a common alphanumeric prefix and a numeric suffix, 0, 1, 2, etc.,
* from high to low bit order. Objects of this class serve to set the lamp
* intensities based on the average bit intensities of the underlying
* register.
************************************************************************
* 2026-11-23  P.Kimpel
*   Original version, from retro-1620 webUI/PanelRegister.js.
***********************************************************************/

export {PanelRegister};

import {PanelLamp} from "./PanelLamp.js";
import {Register} from "../emulator/Register.js";

class PanelRegister {

    constructor(doc, idPrefix, startBitNr, endBitNr) {
        /* Parameters:
            doc         the DOM document for the window
            idPrefix    prefix string for the individual lamp ids
            startBitNr  starting id suffix for the lamps
            endBitNr    ending id suffix for the lamps */

        this.idPrefix = idPrefix;
        this.startBitNr = startBitNr;
        this.endBitNr = endBitNr;
        this.lastValue = 0;                 // prior register value
        this.lamps = new Array(endBitNr+1); // bit lamps

        for (let b=startBitNr; b<=endBitNr; ++b) {
                this.lamps[b] = new PanelLamp(doc, `${idPrefix}${b}`);
        }
    }

    /**************************************/
    update(value) {
        /* Update the register lamps from the value of the parameter. This routine
        compares the value of the register that was previously updated against the new
        one in an attempt to minimize the number of lamp flips that need to be done */
        let lastValue = this.lastValue;
        let thisValue = value >>> 0;    // convert to proper bit mask

        if (thisValue != lastValue) {
            this.lastValue = thisValue; // save it for next time
            lastValue ^= thisValue;     // determine which bits have changed

            let b = this.endBitNr;
            while (lastValue) {
                if (lastValue & 0x01) {
                    this.lamps[b].set(thisValue & 1);
                }

                if (--b < this.startBitNr) {
                    break;              // out of while loop
                } else {
                    lastValue >>>= 1;
                    thisValue >>>= 1;
                }
            }
        }
    }

    /**************************************/
    updateLampGlow(glow) {
        /* Update the register lamps from the bitwise intensity values in the
        array "glow" */
        const endBitNr = this.endBitNr;

        for (let b=this.startBitNr; b<=endBitNr; ++b) {
            this.lamps[b].set(glow[b]);
        }
    }

} // class PanelRegister
