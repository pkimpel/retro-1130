/***********************************************************************
* retro-1130/emulator Register.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for an internal processor register with lamp
* intensity averaging for incandescent bulbs.
*
* Note that in the bit-manipulation methods, the 1130 numbers bits with
* 0 as the high-order bit in the word, but the BitField routines number
* bits with 0 as the low-order bit. Therefore, the bit methods in this
* class reverse the bit numbering internally.
************************************************************************
* 2026-11-20  P.Kimpel
*   Original version, from retro-lgp21/Register.js.
***********************************************************************/

export {Register}

import {BitField} from "./BitField.js";
import {Envir} from "./Envir.js";
import {FlipFlop} from "./FlipFlop.js";

class Register {

    constructor(bits, clock, invisible) {
        /* Constructor for the generic Register class. Defines a binary, twos-
        complement register of "bits" bits.

        "clock" is a reference to the object that maintains the emulation clock.
        It must support the following properties:

            clock.eTime reports the current emulation time in milliseconds.
            Emulation time is used to compute lamp glow decay and a time-weighted
            exponential average intensity.

            clock.cycleTime is the 1130 memory cycle period in ms.

            clock.tickTime is the base clock (1130 T-clock) period in ms and
            is used in the lamp intensity calculation to guarantee that time
            moves forward between changes to the flip-flop state.

        "invisible" should be true if the register does not have a visible
        presence in the UI -- this will inhibit computing average lamp glow values
        for the register.

        Note that it is important to increment clock.eTime in the caller AFTER
        setting new values in registers and flip-flops. This allows the average
        intensity to be computed based on the amount of time a bit was actually in
        that state */

        this.bits = bits;               // number of bits in register
        this.visible = (invisible ? false : true);
        this.lastETime = 0;             // emulation time register was last set
        this.clock = clock;             // local copy of clock object
        this.intVal = 0;                // binary value of register: read-only externally
        this.maxBitNr = bits-1;         // maximum bit number (low-order position)
        this.valueMask = (1<<bits)-1;   // maximum value mask

        this.glow = new Float64Array(bits);     // average lamp glow values
    }

    get value() {
        return this.intVal;
    }

    set value(value) {
        this.set(value);
    }

    /**************************************/
    updateLampGlow(beta=0) {
        /* Updates the lamp glow averages based on this.clock.eTime. Note that the
        glow is always aged by at least one clock tick. Beta is a bias in the
        range (0,1). For normal update, use 0; to freeze the current state, use 1 */
        let eTime = this.clock.eTime;

        if (this.visible) {
            let delta = eTime - this.lastETime;
            if (delta < this.cycleTime) {
                delta = Math.max(delta, 0) + this.clock.tickTime;
                eTime = this.lastETime + delta;
            }

            let alpha = Math.min(delta/FlipFlop.lampPersistence + beta, 1.0);
            let alpha1 = 1.0-alpha;
            let b = 0;
            let bit = 0;
            let v = this.intVal;

            while (v) {
                bit = v % 2;
                v = (v-bit)/2;
                this.glow[b] = this.glow[b]*alpha1 + bit*alpha;
                ++b;
            }

            while (b < this.bits) {
                this.glow[b] *= alpha1;
                ++b;
            }
        }

        this.lastETime = eTime;
    }

    /**************************************/
    set(value) {
        /* Set a binary value into the register. Use this rather than setting
        the value member directly so that average lamp glow can be computed.
        Returns the new value */

        if (this.visible) {
           this.updateLampGlow(0);
        }

        this.intVal = (value >>> 1) & this.valueMask;
        return this.intVal;
    }

    /**************************************/
    inc() {
        /* Increments the value of the register by one, wrapping around to zero
        if the register capacity overflows */

        if (this.visible) {
           this.updateLampGlow(0);
        }

        this.intVal = (this.intVal+1) & this.valueMask;
        return this.intVal;
    }

    /**************************************/
    getBit(bitNr) {
        /* Returns the value of a bit in the register */

        return (bitNr < this.bits ? BitField.bitTest(this.intVal, this.maxBitNr-bitNr) : 0);
    }

    /**************************************/
    setBit(bitNr, value) {
        /* Set a bit on or off in the register. Returns the new register value.
        Note that the glow is always aged by at least one clock tick */
        let eTime = this.clock.eTime;

        if (bitNr < this.bits) {
            const bitX = this.maxBitNr - bitNr;
            const bit = (value ? 1 : 0);

            // Update the lamp glow for the former state.
            if (this.visible) {
                let alpha = Math.min(Math.max(eTime-this.lastETime, this.clock.cycleTime)/
                                     FlipFlop.neonPersistence, 1.0);
                this.glow[bitX] = this.glow[bitX]*(1.0-alpha) + bit*alpha;
            }

            // Set the new state.
            this.intVal = (bit ? BitField.bitSet(this.intVal, bitX) : BitField.bitReset(this.intVal, bitX));
        }

        return this.intVal;
    }

    /**************************************/
    flipBit(bitNr) {
        /* Complements a bit in the register. Returns the new register value. Note
        that the glow is always aged by at least one clock tick */
        let eTime = this.clock.eTime;

        if (bitNr < this.bits) {
            const bitX = this.maxBitNr - bitNr;
            const bit = 1 - BitField.bitTest(this.intVal, bitX);

            // Update the lamp glow for the former state.
            if (this.visible) {
                let alpha = Math.min(Math.max(eTime-this.lastETime, this.clock.cycleTime)/
                                     FlipFlop.neonPersistence, 1.0);
                this.glow[bitX] = this.glow[bitX]*(1.0-alpha) + bit*alpha;
            }

            // Set the new state.
            this.intVal = BitField.bitFlip(this.intVal, bitX);
        }

        return this.intVal;
    }

} // class Register
