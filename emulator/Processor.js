/***********************************************************************
* retro-1130/emulator Processor.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for the IBM 1130 processor.
*
* Primary references:
*   "IBM 1130 Functional Characteristics," Form GA26-5881-6, 7th ed.,
*       April 1972.
*   "IBM Field Engineering Theory of Operation," Form SY26-5978-4, 5th ed.,
*       May 1968. Also known as the "FETOM".
*   "Programming the IBM 1130 and 1800," Clarence B. Germain,
*       Prentice-Hall, 19??.
* IBM manuals are available at http://bitsavers.org/pdf/ibm/1130/.
************************************************************************
* 2026-12-06  P.Kimpel
*   Original version, from retro-1620 Processor.js.
***********************************************************************/

export {Processor}

import {Envir} from "./Envir.js";
import {FlipFlop} from "./FlipFlop.js";
import {Register} from "./Register.js";
import {Timer} from "./Timer.js";


class Processor {

    // Static class properties

    static delayAlpha = 0.001;          // throttling delay average decay factor
    static delayAlpha1 = 1-Processor.delayAlpha;

    static diskAddressSize = 5;         // size of address field in disk sectors
    static diskSectorSize = 105;        // size of a disk sector including address digits

    // Processor states.
    static procStateLimbo = 0;
    static procStateI1 = 1;
    static procStateI2 = 2;
    static procStateIX = 3;
    static procStateIA = 4;
    static procStateE1 = 5;
    static procStateE2 = 6;
    static procStateE3 = 7;

    // Instruction op codes.
    static opXIO  =  1;                 // Execute I/O
    static opSL   =  2;                 // Shift Left (4 variants)
    static opSR   =  3;                 // Shift Right (3 variants)
    static opLDS  =  4;                 // Load Status
    static opSTS  =  5;                 // Store Status
    static opWAIT =  6;                 // WAIT for START or interrupt
    static opBSI  =  8;                 // Branch and Store IAR
    static opBSC  =  9;                 // Branch or Skip on Condition
    static opLDX  = 12;                 // Load Index Register
    static opSTX  = 13;                 // Store Index Register
    static opMDX  = 14;                 // Modify Index and Skip
    static opA    = 16;                 // Add
    static opAD   = 17;                 // Add Double
    static opS    = 18;                 // Subtract
    static opSD   = 19;                 // Subtract Double
    static opM    = 20;                 // Multiply
    static opD    = 21;                 // Divide
    static opLD   = 24;                 // Load Accumulator
    static opLDD  = 25;                 // Load Double
    static opSTO  = 26;                 // Store Accumulator
    static opSTD  = 27;                 // Store Double
    static opAND  = 28;                 // Logical AND
    static opOR   = 29;                 // Logical OR
    static opEOR  = 30;                 // Logical Exclusive OR (XOR)

    // Interrupt Level Masks.
    static intLevel0Mask = 0b100000;
    static intLevel1Mask = 0b010000;
    static intLevel2Mask = 0b001000;
    static intLevel3Mask = 0b000100;
    static intLevel4Mask = 0b000010;
    static intLevel5Mask = 0b000001;

    // Console Mode Switch states.
    static modeSS = 0;                  // single-step stop at end of T-clock cycle
    static modeSMC = 1;                 // single-step stop at end of memory cycle
    static modeINTRUN = 2;              // interrupt at end of every instruction
    static modeRUN = 3;                 // continuous running
    static modeSI = 4;                  // single-step stop at end of instruction
    static modeDISP = 5;                // display word at IAR in B register
    static modeLOAD = 6;                // load data entry switches into B


    constructor(context) {
        /* Constructor for the 1130 processor object. The "context" object
        supplies references for objects from the 1130 emulator global environment */

        this.context = context;
        this.devices = null;                                    // initialized in this.powerUp()
        this.envir = new Envir();
        this.modelAtts = this.envir.configure(context.config.getNode("model"));
        this.memAddrMask = this.envir.memorySize-1;             // mask of usable address bits (power of 2 minus 1)

        // Core Memory - 16-bit twos-complement integers.
        this.MM = new Uint16Array(this.envir.memorySize);

        // Main Panel registers.
        this.regI =  new Register(16, this.envir, true);        // instruction address register (IAR)
        this.regM =  new Register(16, this.envir, true);        // memory address register
        this.regB =  new Register(16, this.envir, true);        // memory buffer register
        this.regD =  new Register(16, this.envir, true);        // arithmetic factor register
        this.regA =  new Register(16, this.envir, true);        // accumulator register
        this.regQ =  new Register(16, this.envir, true);        // accumulator extension register

        this.regT =  new Register( 8, this.envir, true);        // T-clock states register (tracks this.tState)
        this.regOR = new Register( 5, this.envir, true);        // operation code register
        this.regIL = new Register( 6, this.envir, true);        // interrupt levels
        this.regCE = new Register( 8, this.envir, true);        // CE diagnostic lamps
        this.regCC = new Register( 6, this.envir, true);        // cycle control counter

        this.regTag= new Register( 2, this.envir, true);        // instruction tag bits
        this.regU =  new Register(16, this.envir, false);       // temporary accumulator storage

        // Execution State flip-flops.
        this.ffRUN = new FlipFlop(this.envir, true);            // processor run (T-clock running)
        this.ffI1 =  new FlipFlop(this.envir, true);            // in processor I1 state
        this.ffI2 =  new FlipFlop(this.envir, true);            // in processor I2 state
        this.ffIX =  new FlipFlop(this.envir, true);            // in processor IX state
        this.ffIA =  new FlipFlop(this.envir, true);            // in processor IA state
        this.ffE1 =  new FlipFlop(this.envir, true);            // in processor E1 state
        this.ffE2 =  new FlipFlop(this.envir, true);            // in processor E2 state
        this.ffE3 =  new FlipFlop(this.envir, true);            // in processor E3 state
        this.ffX7 =  new FlipFlop(this.envir, true);            // true => not doing cycle steal

        // Operation flip-flops.
        this.ffF5 =  new FlipFlop(this.envir, true);            // instruction format bit
        this.ffM8 =  new FlipFlop(this.envir, true);            // instruction modifier 8 bit
        this.ffM9 =  new FlipFlop(this.envir, true);            // instruction modifier 9 bit

        this.ffP1 =  new FlipFlop(this.envir, true);            // memory even parity byte 1
        this.ffP2 =  new FlipFlop(this.envir, true);            // memory even parity byte 2
        this.ffW =   new FlipFlop(this.envir, true);            // processor in Wait state
        this.ffADD = new FlipFlop(this.envir, true);            // add circuits enabled
        this.ffAC =  new FlipFlop(this.envir, true);            // arithmetic control enabled
        this.ffSC =  new FlipFlop(this.envir, true);            // shift control enabled

        this.ffXR1 = new FlipFlop(this.envir, true);            // index register 1 selected
        this.ffXR2 = new FlipFlop(this.envir, true);            // index register 2 selected
        this.ffXR3 = new FlipFlop(this.envir, true);            // index register 3 selected

        this.ffAS =  new FlipFlop(this.envir, true);            // arithmetic sign
        this.ffTC =  new FlipFlop(this.envir, true);            // temporary carry
        this.ffZR =  new FlipFlop(this.envir, true);            // zero remainder

        this.ffC  =  new FlipFlop(this.envir, true);            // carry out of A register
        this.ffO  =  new FlipFlop(this.envir, true);            // arithmetic overflow

        // Synchronous Communication Adapter flip-flops.
        this.ffRDY = new FlipFlop(this.envir, true);            // data set ready
        this.ffABL = new FlipFlop(this.envir, true);            // adapter ring respond enabled
        this.ffREC = new FlipFlop(this.envir, true);            // adapter receive state
        this.ffTSM = new FlipFlop(this.envir, true);            // adapter transmit state
        this.ffBFR = new FlipFlop(this.envir, true);            // buffer contains data
        this.ffCLX = new FlipFlop(this.envir, true);            // receive clock running
        this.ffDI =  new FlipFlop(this.envir, true);            // data-in indicator
        this.ffCP =  new FlipFlop(this.envir, true);            // adapter in character phase

        // Instruction & Execution Cycle Gates
        this.procStateFFs = [null, /* Limbo state */
            this.ffI1, this.ffI2, this.ffIX, this.ffIA,
            this.ffE1, this.ffE2, this.ffE3];
        this.tStateFFs = [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];

        // Console Switches
        this.alarmSwitch = 0;                           // SCA alarm switch state
        this.dataEntrySwitchMask = 0;                   // mask of console switch settings
        this.keyboardSwitch = 0;                        // keyboard/console switch state
        this.modeSwitch = 0;                            // mode knob position (SS=0, RUN=3, LOAD=6)

        // Op Code Attributes
        this.opAddress = 0;                             // address of current op code
        this.opCode = 0;                                // value of current op code
        this.opFormat = 0;                              // format of current op code
        this.opTag = 0;                                 // tag bits of current op code
        this.opM8 = 0;                                  // modifier bit 8 (indirect addressing)
        this.opM9 = 0;                                  // modifier bit 9
        this.opIndexable = 0;                           // op code is valid for indexing addresses
        this.opAtts = new Array(32);                    // op code attributes table
        this.opThisAtts = null;                         // op code attributes for current op

        // General emulator state
        this.avgThrottleDelay = 0;                      // running average throttling delay, ms
        this.avgThrottleDelta = 0;                      // running average throttling delay deviation, ms
        this.instructionCount = 0                       // number of instructions executed
        this.limboEntryFcn = null;                      // function to call on entering LimboState
        this.limboEntryContext = null;                  // object context to apply to limboEntryFcn
        this.procState = Processor.procStateLimbo;      // processor instruction load/execute state
        this.running = false;                           // true when this.run() is active
        this.runTime = 0;                               // actual system run time, ms
        this.stopLatch = 0;                             // 1 => stop processor at end of T-cycle
        this.tracing = false;                           // instruction trace is active
        this.traceLine = "";                            // instruction trace fields
        this.traceAddr = "";                            // operand address
        this.traceAddrLabel = "";                       // label for operand trace data
        this.tState = 0;                                // current T-clock state [0-7]

        // I/O Interrupt Mechanism
        this.intLevelReqMask = 0;                       // interrupt levels requested by devices
        this.intLevelMask = 0;                          // interrupt levels recognized by CPU, parallels regIL
        this.intReqMask = 0;                            // interrupt levels not yet vectored (reset at I2T6)
        this.intCurrentMask = 0;                        // mask bit for interrupt level currently being serviced
        this.intAttributes = [                          // interrupt info indexed by level:
            {vector: 0x008, ilsw: 0, devMask: 0},           // vector:   BSI vector address
            {vector: 0x009, ilsw: 0, devMask: 0},           // ilsw:     current mask of ILSW device bits
            {vector: 0x00A, ilsw: 0, devMask: 0},           // devMask:  mask bit for device currently being serviced
            {vector: 0x00B, ilsw: 0, devMask: 0},
            {vector: 0x00C, ilsw: 0, devMask: 0},
            {vector: 0x00D, ilsw: 0, devMask: 0}];
        this.intLevelMasks = [                          // index by level to get its mask
            0b100000, 0b010000, 0b001000, 0b000100, 0b000010, 0b000001];
        this.intTopLevel = [                            // index by level mask to get top level, -1 => no int
            -1, 5,  4,  4,  3,  3,  3,  3,  2,  2,  2,  2,  2,  2,  2,  2,
            1,  1,  1,  1,  1,  1,  1,  1,  1,  1,  1,  1,  1,  1,  1,  1,
            0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,
            0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0];

        // I/O Subsystem
        this.ioDevice = null;                           // I/O device object
        this.ioSelectNr = 0;                            // I/O channel from Q8/Q9
        this.ioVariant = 0;                             // I/O function variant from Q10/Q11
        this.ioDiskDriveCode = 0;                       // Module number for disk I/O

        const buildOpAtts = (opCode, mnem,
                opValid, short, noEA, shift, indexable, xr) => {
            this.opAtts[opCode] = {
                mnem,                   // op code mnemonic
                opValid,                // op code is valid
                short,                  // short format only
                noEA,                   // no effective address computed
                shift,                  // shift instruction (short format only, no displacement)
                indexable,              // address indexing allowed (BSI, BSC have special conditions)
                xr,                     // index register instruction
                };
        };

        //          op,  mnem    v   s nea shf  ix  xr
        buildOpAtts( 0, "<00>",  0,  1,  0,  0,  0,  0);  // 00000
        buildOpAtts( 1, "XIO ",  1,  0,  0,  0,  1,  0);  // 00001
        buildOpAtts( 2, "SL  ",  1,  1,  1,  1,  1,  0);  // 00010
        buildOpAtts( 3, "SR  ",  1,  1,  1,  1,  1,  0);  // 00011
        buildOpAtts( 4, "LDS ",  1,  1,  1,  0,  0,  0);  // 00100
        buildOpAtts( 5, "STS ",  1,  0,  0,  0,  1,  0);  // 00101
        buildOpAtts( 6, "WAIT",  1,  1,  1,  0,  0,  0);  // 01110
        buildOpAtts( 7, "<07>",  0,  1,  0,  0,  0,  0);  // 01111
        buildOpAtts( 8, "BSI ",  1,  0,  0,  0,  1,  0);  // 01000
        buildOpAtts( 9, "BSC ",  1,  0,  0,  0,  1,  0);  // 01001
        buildOpAtts(10, "<0A>",  0,  1,  0,  0,  0,  0);  // 01010
        buildOpAtts(11, "<0B>",  0,  1,  0,  0,  0,  0);  // 01011
        buildOpAtts(12, "LDX ",  1,  0,  0,  0,  0,  1);  // 01100
        buildOpAtts(13, "STX ",  1,  0,  0,  0,  0,  1);  // 01101
        buildOpAtts(14, "MDX ",  1,  0,  0,  0,  0,  1);  // 01110
        buildOpAtts(15, "<0F>",  0,  1,  0,  0,  0,  0);  // 01111
        buildOpAtts(16, "A   ",  1,  0,  0,  0,  1,  0);  // 10000
        buildOpAtts(17, "AD  ",  1,  0,  0,  0,  1,  0);  // 10001
        buildOpAtts(18, "S   ",  1,  0,  0,  0,  1,  0);  // 10010
        buildOpAtts(19, "SD  ",  1,  0,  0,  0,  1,  0);  // 10011
        buildOpAtts(20, "M   ",  1,  0,  0,  0,  1,  0);  // 10100
        buildOpAtts(21, "D   ",  1,  0,  0,  0,  1,  0);  // 10101
        buildOpAtts(22, "<16>",  0,  1,  0,  0,  0,  0);  // 10110
        buildOpAtts(23, "<17>",  0,  1,  0,  0,  0,  0);  // 10111
        buildOpAtts(24, "LD  ",  1,  0,  0,  0,  1,  0);  // 11000
        buildOpAtts(25, "LDD ",  1,  0,  0,  0,  1,  0);  // 11001
        buildOpAtts(26, "STO ",  1,  0,  0,  0,  1,  0);  // 11010
        buildOpAtts(27, "STD ",  1,  0,  0,  0,  1,  0);  // 11011
        buildOpAtts(28, "AND ",  1,  0,  0,  0,  1,  0);  // 11100
        buildOpAtts(29, "OR  ",  1,  0,  0,  0,  1,  0);  // 11101
        buildOpAtts(30, "EOR ",  1,  0,  0,  0,  1,  0);  // 11110
        buildOpAtts(31, "<1F>",  0,  1,  0,  0,  0,  0);  // 11111
    }


    /*******************************************************************
    *  Utility Methods                                                 *
    *******************************************************************/

    /**************************************/
    loadCMEMFile(buffer) {
        /* Clears memory and then loads it from the text of the buffer passed
        as a parameter. The system must be in MANUAL and not AUTOMATIC mode.
        Sets IR1 to zero and resets BR_EXEC at the end.
        Returns a (possibly empty) string with the result of the load */
        let addr = 0;                   // current memory address
        let bufLength = buffer.length;  // length of the "buffer"
        let errors = 0;                 // number of errors detected
        let errMsg = "";                // description of last error
        let index = 0;                  // offset into "buffer"
        let line = "";                  // one line from the file image
        let lineNr = 0;                 // file image 1-relative line number
        let match = null;               // result of eolRex.exec()

        const eolRex = /([^\n\r\f]*)((:?\r[\n\f]?)|\n|\f)?/g;
        const addrRex = /^([0-9]{0,5})\s*:/;
        const dataSplitRex = /\s+/;
        const fullHexRex = /^[0-1]?[0-9a-fA-F]$/;

        let digitRex = /^[0-1]?[0-9acfACF]$/;

        const loadMemory = (addr, data) => {
            /* Loads a string of space-delimited hex digit values to memory
            starting at "addr". Returns the next address to be stored */
            let odd = addr & 1;         // even/odd address flag

            this.regMAR.binaryValue = addr;
            this.fetch();

            let digits = data.split(dataSplitRex);
            for (let c of digits) {
                if (!digitRex.test(c)) {
                    ++errors;
                    errMsg = `Invalid digit value "${c}" @${addr}, line ${lineNr}`;
                    c = "0";
                }

                let d = parseInt(c, 16);
                if (odd) {
                    this.regMIR.odd = Envir.oddParity5[d];
                    this.store();
                    this.regMAR.incr(2);
                    this.fetch();

                } else {
                    this.regMIR.even = Envir.oddParity5[d];
                }

                ++addr;
                odd = 1-odd;
            }

            if (odd) {
                this.store();
            }

            return addr;
        };

        const loadTabStops = (tabList) => {
            /* Parses the sting "tabList" to produce a comma-delimited list of
            typewriter tab stops. Passes that list to the Typewriter to be set
            as a temporary set of tab stops. The persistent Typewriter
            configuration data is not altered. This is a bit of a kludge, but
            it's good enough for the purpose at hand */
            let stopNrs = tabList.split(/[^0-9]+/);

            let stops = this.devices.typewriter.parseTabStops(stopNrs.join(","), this.window);
            if (stops) {
                this.devices.typewriter.tabStops = stops;
                this.devices.typewriter.$$("TabStops").value =
                        this.devices.typewriter.formatTabStops(stops);
            }
        };

        // First, make sure we're in the proper state.
        if (!(this.gatePOWER_ON.value && this.gateMANUAL.value && !this.gateAUTOMATIC.value)) {
            return "Invalid processor state.";
        }

        // Second, clear memory to zeroes.
        this.regMIR.clear();
        this.MM.fill(this.regMIR.value);

        // Read the lines from the file image.
        while (index < bufLength) {
            eolRex.lastIndex = index;
            match = eolRex.exec(buffer);
            if (!match) {               // assume EOF if no delimiter
                line = "";
                index = bufLength;
            } else {                    // process the extracted line
                ++lineNr;
                index += match[0].length;
                line = match[1].trimEnd().toLowerCase();
                let length = line.length;
                match = addrRex.exec(line);
                if (!match) {           // it's not an address:data line
                    if (length == 0) {
                        // empty line -- ignore
                    } else {
                        switch (line.at(0)) {
                        case "/":       // comment line -- ignore
                            break;
                        case "*":       // settings line
                            line = line.substring(1).trim();
                            if (line.startsWith("tabs")) {
                                loadTabStops(line.substring(4).trim());
                            } else if (line.startsWith("invalid")) {
                                digitRex = fullHexRex;
                            }
                            break;
                        default:        // it's something else
                            if (line.trim().at(0) != "/") {
                                ++errors;
                                errMsg = `Unrecognized line ${lineNr}`;
                            }
                            break;
                        }
                    }
                } else {                // process an address:data line
                    let prefix = match[1];
                    if (prefix.length > 0) {
                        addr = parseInt(prefix, 10) ?? 0;
                    }

                    let data = line.substring(match[0].length).trim();
                    let x = data.indexOf("/");
                    if (x >= 0) {
                        data = data.substring(0, x).trim();
                    }

                    addr = loadMemory(addr, data);
                }
            }
        }

        // Finally, clear IR1 and BR_EXEC.
        this.regIR1.value = this.regMAR.clear();
        this.manualReset();
        return (errors ? `${errors} error(s), last was ${errMsg}.` : "");
    }

    /**************************************/
    updateLampGlow(beta) {
        /* Updates the lamp glow for all registers and flip-flops in the
        system. Beta is a bias in the range (0,1). For normal update use 0;
        to freeze the current state in the lamps use 1 */
        const gamma = (this.stopLatch ? 1 : beta || 0);

        // Control Gates
        // Main Panel registers.
        this.regI.updateLampGlow(gamma);
        this.regM.updateLampGlow(gamma);
        this.regB.updateLampGlow(gamma);
        this.regD.updateLampGlow(gamma);
        this.regA.updateLampGlow(gamma);
        this.regQ.updateLampGlow(gamma);

        this.regT.updateLampGlow(gamma);
        this.regOR.updateLampGlow(gamma);
        this.regIL.updateLampGlow(gamma);
        this.regCE.updateLampGlow(gamma);
        this.regCC.updateLampGlow(gamma);

        this.regTag.updateLampGlow(gamma);
        //this.regU.updateLampGlow(gamma);      // register not visible

        // Execution State flip-flops.
        this.ffRUN.updateLampGlow(gamma);
        this.ffI1.updateLampGlow(gamma);
        this.ffI2.updateLampGlow(gamma);
        this.ffIX.updateLampGlow(gamma);
        this.ffIA.updateLampGlow(gamma);
        this.ffE1.updateLampGlow(gamma);
        this.ffE2.updateLampGlow(gamma);
        this.ffE3.updateLampGlow(gamma);
        this.ffX7.updateLampGlow(gamma);

        // Operation flip-flops.
        this.ffF5.updateLampGlow(gamma);
        this.ffM8.updateLampGlow(gamma);
        this.ffM9.updateLampGlow(gamma);

        this.ffP1.updateLampGlow(gamma);
        this.ffP2.updateLampGlow(gamma);
        this.ffW.updateLampGlow(gamma);
        this.ffADD.updateLampGlow(gamma);
        this.ffAC.updateLampGlow(gamma);
        this.ffSC.updateLampGlow(gamma);

        this.ffXR1.updateLampGlow(gamma);
        this.ffXR2.updateLampGlow(gamma);
        this.ffXR3.updateLampGlow(gamma);

        this.ffAS.updateLampGlow(gamma);
        this.ffTC.updateLampGlow(gamma);
        this.ffZR.updateLampGlow(gamma);

        // Synchronous Communication Adapter flip-flops.
        this.ffRDY.updateLampGlow(gamma);
        this.ffABL.updateLampGlow(gamma);
        this.ffREC.updateLampGlow(gamma);
        this.ffTSM.updateLampGlow(gamma);
        this.ffBFR.updateLampGlow(gamma);
        this.ffCLX.updateLampGlow(gamma);
        this.ffDI.updateLampGlow(gamma);
        this.ffCP.updateLampGlow(gamma);
    }

    /**************************************/
    stepAdd() {
        /* Executes one step in the 1130 addition algorithm. Augend is in A,
        addend is in D. D is added to A without carries, while simulataneously
        the carries are shifted one bit to the left and stored in D. Addition
        is complete when D becomes zero, at which point the ADD flip-flop is
        turned off. Returns the state of carry out of the high-order bit */
        const a = this.A.value;         // augend
        const d = this.D.value;         // addend
        let c = a & d;                  // addition carries, equiv to (~sum & d)
        let carryOut = 0;               // carry out of high end

        if (c & Envir.signBitMask) {
            c ^= Envir.signBitMask;
            carryOut = 1;
        }

        this.A.value = a ^ d;           // sum without carries
        this.D.value = c << 1;          // shifted carries for next cycle
        if (c == 0) {
            this.ffAC.value = 0;        // signal that addition is completed
        }

        return carryOut;
    }

    /**************************************/
    stepSubtract() {
        /* Executes one step in the 1130 subtraction algorithm. Subtrahend is
        in A, minuend is in D. D is subtracted to A without carries, while
        simulataneously the carries are shifted one bit to the left and stored
        in D. Subtraction is complete when D becomes zero, at which point the
        SC flip-flop is turned off. Returns the state of carry out of the
        high-order bit */
        const a = this.A.value;         // augend
        const d = this.D.value;         // addend
        const diff = a ^ d;             // difference without borrows
        let c = diff & d;               // subtraction borrows
        let carryOut = 0;               // carry out of high end

        if (c & Envir.signBitMask) {
            c ^= Envir.signBitMask;
            carryOut = 1;
        }

        this.A.value = diff;
        this.D.value = c << 1;          // shifted borrows for next cycle
        if (c == 0) {
            this.ffAC.value = 0;        // signal that subtraction is completed
        }

        return carryOut;
    }


    /*******************************************************************
    *  Tracing Methods                                                 *
    *******************************************************************/

    /**************************************/
    traceState() {
        /* Debugging routine to write selected Processor state to the JavaScript
        console. There is no standard way to invoke this -- you have to insert a
        call somewhere in the code (and take it back out when you're done!) */

        console.debug("%2i %s %s %s | %s %s %s %s | %s %s %s %s | %i %i %i %i|%i %i %i %i|%i %i %i %i|%i %i %i %i|%i %i | %s %s %s %s",
            this.procState, this.regOP.toBCDString(),
            this.regIR1.toBCDString(), this.regIR2.toBCDString(),
            this.regOR1.toBCDString(), this.regOR2.toBCDString(), this.regOR3.toBCDString(),
            this.regOR4.toBCDString(), this.regPR1.toBCDString(), this.regPR2.toBCDString(),
            this.regMQ.toBCDString(), this.regDR.toBCDString(),
            this.gateFL_1.value, this.gateFL_2.value, this.gateFIELD_MK_1.value, this.gateFIELD_MK_2.value,
            this.gate1ST_CYC.value, this.gate1ST_CYC_DELAYD.value, this.gateDIV_1_CYC.value, this.gateDVD_L_CYC.value,
            this.gateADD_ENT.value, this.gateADD_MODE.value, this.gate2_DIG_CNTRL.value, this.gateCOMP.value,
            this.gateCARRY_IN.value, this.gateCARRY_OUT.value, this.gateDVD_SIGN.value, this.gateLAST_LD_CYC.value,
            this.gateHP.value, this.gateEZ.value,
            this.regMBR.even.toString(16).padStart(2, "0"), this.regMBR.odd.toString(16).padStart(2, "0"),
            this.regMIR.even.toString(16).padStart(2, "0"), this.regMIR.odd.toString(16).padStart(2, "0"));
    }

    /**************************************/
    traceInstruction() {
        /* Traces the instruction just executed */

        console.log(`<TRACE> ${this.traceLine}  ${this.tracePData}  ${this.traceQData}`);

        this.traceLine = this.tracePData = this.tracePLabel = this.traceQData = this.traceQLabel = "";
    }


    /*******************************************************************
    *  Memory Subsystem                                                *
    *******************************************************************/

    /**************************************/
    fetch(addr) {
        /* Fetches the word from memory at the specified address into D.
        The emulator does not store parity, but does set P1 & P2 based on
        correct parity */
        const word = this.MM[addr & this.memSizeMask];

        this.regB.value = word;
        this.ffP1.value = 1 - (Envir.oddParity8[(word >>> 8) & 0xFF] >>> 8);
        this.ffP2.value = 1 - (Envir.oddParity8[word & 0xFF] >>> 8);
    }

    /**************************************/
    store(addr) {
        /* Stores the word in the B register to the specified address.
        The emulator sets P1 & P2 based on correct parity but does not store
        parity bits in memory */
        const word = this.regD.value;

        this.MM[addr & this.memSizeMask] = word;
        this.ffP1.value = 1 - (Envir.oddParity8[(word >>> 8) & 0xFF] >>> 8);
        this.ffP2.value = 1 - (Envir.oddParity8[word & 0xFF] >>> 8);
    }


    /*******************************************************************
    *  Input/Output Subsystem                                          *
    *******************************************************************/

    // T B D //


    /*******************************************************************
    *  Instruction Cycle                                               *
    *******************************************************************/

    /*************************************/
    setProcState(state) {
        /* Sets the current processor state and resets the previous state
        Unconditionally sets the T-clock to 0 */

        let ff = this.procStateFFs[this.procState];
        if (ff) {
            ff.value = 0;
        }

        this.procState = state;
        this.tState = 0;
        ff = this.procStateFFs[state];
        if (ff) {
            ff.value = 1;
        } else if (state != Processor.procStateLimbo) {
            this.panic(`>>EMULATOR INVALID PROC STATE: ${state}`);
            debugger;
        }
    }

    /**************************************/
    endOp() {
        /* Terminates execution of the current instruction, sets processor state
        to I1 and the T-clock to T0 */

        if (this.opTag) {
            this.ffXR1.value = 0;
            this.ffXR2.value = 0;
            this.ffXR3.value = 0;
        }

        this.setProcState(Processor.procStateI1);
        if (this.modeSwitch == Processor.modeSI) {
            this.stopLatch = true;      // SI => stop at end of instruction
        } else if (this.modeSwitch == Processor.modeINTRUN) {
            this.requestInterrupt(5, 0x8000);   // interrupt run mode
        }

        if (this.intLevelReqMask) {
            this.recognizeInterrupt();
        }
    }

    /**************************************/
    requestInterrupt(level, devMask) {
        /* Sets an interrupt level request from an I/O device. If the Processor
        presently is in a WAIT state, recognizes the interrupt here and starts
        the Processor. Otherwise, the interrupt will be recognized during the
        next endOp */
        const levelMask = this.intLevelMasks[level];

        this.intAttributes[level].ilsw |= devMask;      // record the requesting device
        this.intLevelReqMask |= levelMask;              // record the request level
        if (this.ffW.value) {                           // if CPU is in a WAIT state, start it
            this.recognizeInterrupt();
            if (!this.running) {
                this.run();
            }
        }
    }

    /**************************************/
    recognizeInterrupt() {
        /* Handles recognization of all currently requested interrupt levels
        from either endOp or a Processor WAIT state. Sets the level and request
        triggers, then turns off the request levels */

        // ?? Defer resetting this.intLevelReqMask until the DSW is sensed ?? //

        while (this.intLevelReqMask) {
            const level = this.intTopLevel[this.intLevelReqMask];
            const mask = this.intLevelMasks[level];
            this.intLevelReqMask &= ~mask;      // turn off the request mask bit
            if (!(this.intLevelMask & mask)) {  // if this level hasn't been recognized
                this.regIL.value |= mask;       // set console lamp FF
                this.intLevelMask |= mask;      // set level mask bit (echos regIL)
                this.intReqMask |= mask;        // set level req mask bit
            }
        }
    }

    /**************************************/
    resetInterrupt(level) {
        /* Resets the interrupt at the specified level */
        const mask = this.intLevelMasks[level];
        const atts = this.intAttributes[level];

        atts.ilsw &= ~atts.devMask;
        atts.devMask = 0;
        if (atts.ilsw) {                        // interrupts still pending: reassert the request
            this.intReqMask |= mask;
        } else {                                // no more pending interrupts at this level
            this.regIL.value &= ~mask;          // set console lamp FF
            this.intLevelMask &= ~mask;         // set level mask bit (echos regIL)
            this.intReqMask &= ~mask;           // set level req mask bit
            this.intCurrentMask &= ~mask;       // force re-evaluation of highest priority pending
        }
    }

    /**************************************/
    stepI1Cycle() {
        /* Executes the I1 Cycle. Reads next instruction word per regI, loads
        control registers from instruction word, plus additional operations
        based on the format and tag bits. Continues on to the I2 Cycle, end op,
        indexing, indirection, or the E1 Cycle as needed */

        switch (this.tState) {
        case 0:
            ++this.instructionCount;
            this.ffADD.value = 0;

            if (!(this.intReqMask > this.intCurrentMask)) {     // no higher-level interrupt pending
                this.regM.value = this.opAddress = this.regI.value;
                this.regI.inc(1);
                this.fetch(this.opAddress);                     // read instruction word into B
            }

            this.regD.value = 0;
            break;

        case 1:
            if (this.intReqMask > this.intCurrentMask) {        // higher-level interrupt pending
                this.B.value = (Processor.opBSI << 11) | 0x480; // inject BSI, F=1, IA
            } else {
                this.regU.value = this.regA.value;
                this.regA.value = 0;
            }
            break;

        case 2: {
            const word = this.regB.value;
            this.regOR.value = this.opCode = (word >>> 11) & 0x1F;
            this.opThisAtts = this.opAtts[this.opCode];

            this.ffF5.value = this.opForamt = (word >>> 10) & 0x01;     // format bit
            this.regTag.value = this.opTag = (word >>> 8) & 0x03;       // tag bits
            this.ffM8.value = this.opM8 = (word >>> 7) & 0x01;          // modifier bit 8
            this.ffM9.value = this.opM9 = (word >>> 6) & 0x01;          // modifier bit 9

            // Sign-extend the 8-bit displacement to 16 bits.
            this.regD.value = ((word << 24) >> 24) & 0xFFFF;
            }
            break;

        case 3:
            switch (this.opCode) {
            case Processor.opSL:
                this.regA.value = this.regU.value;              // restore A after EA calculation
                if (this.opTag == 0) {
                    this.regCC.value = this.B.value & 0x3F;     // set shift count from displacement
                }
                this.stepI1T3ShiftLeft();
                break;
            case Processor.opSR:
                // ?? Enter Shift Right I-1 logic.
                break;
            default:
                if (this.opCode == Processor.opSTS || !(this.opCode == Processor.opLDX || this.opTag != 0)) {
                    this.regA.value = this.regI.value;
                }

                switch (this.opCode) {
                case Processor.opBSI:
                    // ?? Enter Branch and Store IAR I-1 logic.
                    break;
                case Processor.opBSC:
                    // ?? Enter Branch or Skip on Condition I-1 logic.
                    break;
                case Processor.opWAIT:
                    // ?? Enter Wait I-1 logic.
                    break;
                case Processor.opLDS:
                    // ?? Enter Load Status I-1 logic.
                    break;
                default:
                    if (!this.opFormat) {                       // initiate displacement add
                        this.ffAC.value = 1;
                        this.ffADD.value = 1;
                    }
                    break;
                }
                break;
            }
            break;

        case 4:
            if (this.ffAC.value) {
                stepAdd();                                      // do displacement add
            }
            break;

        case 5:
            if (this.ffAC.value) {
                stepAdd();                                      // do displacement add
            }

            switch (this.opCode) {
            case Processor.opSL:
                if (this.opTag) {
                    this.regCC.value = 1;
                }
                break;
            case Processor.opM:
                this.regCC.value = 16;
                break;
            case Processor.opD:
                this.regCC.value = 18;
                break;
            default:
                this.regCC.value = 1;
                break;
            }
            break;

        case 6:
            if (this.ffAC.value) {
                stepAdd();                                      // do displacement add
            } else if (this.ffF5.value && !this.opThisAtts.shift) {
                if (this.opCode == Processor.opMDX && this.opTag == 0) {
                    this.ffM8.value = this.opM8 = 1;            // force indirect addressing
                }
            }
            break;

        case 7:
            if (this.ffAC.value) {
                stepAdd();                                      // do displacement add
            } else if (this.opFormat && !this.opThisAtts.shift) {
                this.setProcState(Processor.procStateI2);
            } else if (this.regCC.value == 0) {
                this.endOp();
            } else if (this.opTag && this.opThisAtts.indexable) {
                this.setProcState(Processor.procStateIX);
            } else if (this.opFormat && this.opM8) {
                this.setProcState(Processor.procStateIA);
            } else {
                this.enterECycle();
            }
            break;
        }
    }

    /**************************************/
    stepShiftLeftT3() {
        /* Executes the common portion of Shift Left that runs in T3 of I1 or
        IX cycles */

        this.ffSC.value = 1;                            // set shift control

    }

    /**************************************/
    stepI2Cycle() {
        /* Executes the I2 Cycle to load the second word of a format=1
        instruction. If an interrupt is being triggered, loads the vector
        address for that level instead of reading a word from memory, resets
        the Req bit for that level and sets that level as the current level.
        Continues on to end op, indexing, indirection, or the E1 Cycle as
        needed  */

        switch (this.tState) {
        case 0:
            if (!(this.intReqMask > this.intCurrentMask)) {      // no interrupt vector pending
                this.regM.value = this.regI.value;
                this.regI.inc(1);
                this.fetch(this.regM.value);                    // read second word into B
            }
            break;

        case 1:
            if (this.intReqMask > this.intCurrentMask) {        // interrupt vector pending
                const level = this.intTopLevel[this.intReqMask];
                this.regB.value = this.intAttributes[level].vector;
            }
            break;

        case 2:
            this.regD.value = this.regB.value;
            break;

        case 4:
            this.regA.value = this.regD.value;
            break;

        case 6:
            if (this.intReqMask > this.intCurrentMask) {
                const level = this.intTopLevel[this.intReqMask];
                const mask = this.intLevelMasks[level];
                this.intReqMask &= ~mask;                       // reset the req FF
                this.intCurrentMask = mask;                     // we're now running at this interrupt level
            }
            break;

        case 7:
            if (this.regCC.value == 0) {
                this.endOp();
            } else if (this.opTag && this.opThisAtts.indexable) {
                this.setProcState(Processor.procStateIX);
            } else if (this.opFormat && this.opM8) {
                this.setProcState(Processor.procStateIA);
            } else {
                this.enterECycle();
            }
            break;
        }

    }

    /**************************************/
    stepIXCycle() {
        /* Executes the IX Cycle to add the contents of an index register to
        the effective address in A. Continues on to end op,
        indirection, or the E1 Cycle as needed */

        switch (this.tState) {
        case 0:
            switch (this.opTag) {
            case 1:
                this.ffXR1.value = 1;
                break;
            case 2:
                this.ffXR2.value = 1;
                break;
            case 3:
                this.ffXR3.value = 1;
                break;
            }

            this.fetch(this.opTag);     // load index register value to B
            break;

        case 2:
            this.regD.value = this.regB.value;
            break;

        case 3:
            switch (this.opCode) {
            case Processor.opSL:
                this.regCC.value = this.B.value & 0x3F;
                this.ffSC.value = 1;
                break;
            default:
                this.ffAC.value = 1;
                break;
            }
            break;

        case 4:
        case 5:
        case 6:
            if (this.ffAC.value) {
                stepAdd();              // do indexed address add
            }
            break;

        case 7:
            if (this.ffAC.value) {
                stepAdd();                                      // do displacement add
            } else if (this.regCC.value == 0) {
                this.endOp();
            } else if (this.opFormat && this.opM8) {
                this.setProcState(Processor.procStateIA);
            } else {
                this.enterECycle();
            }
            break;
        }
    }

    /**************************************/
    stepIACycle() {
        /* Executes the IA Cycle to load an indirect address as the effective
        address. Continues on to end op or the E1 Cycle as needed */

        switch (this.tState) {
        case 0:
            this.regM.value = this.regI.value;
            break;

        case 2:
            this.regD.value = this.regB.value;
            break;

        case 3:
            this.regA.value = this.regA.value;
            break;

        case 7:
            if (this.regCC.value == 0) {
                this.endOp();
            } else {
                this.enterECycle();
            }
            break;
        }
    }


    /*******************************************************************
    *  Execution Cycle                                                 *
    *******************************************************************/

    /**************************************/
    enterECycle() {
        /* Determines whether an instruction should enter the E1 cycle upon
        completion of its I-Cycles. If not, simply does endOp */

        /***** P R E L I M I N A R Y *****/

        this.setProcState(Processor.procStateE1);
    }

    /**************************************/
    stepE1Cycle() {
        /* Executes the E1 Cycle */

        switch (this.opCode) {

        default:
            this.panic(`E-1 op not implemented ${this.opCode}`);
            break;
        }
    }

    /**************************************/
    stepE2Cycle() {
        /* Executes E2 Cycle */
        const op = this.opCode;

        switch (op) {

        default:
            this.panic(`E-2 op not implemented ${op}`);
            break;
        }
    }

    /**************************************/
    stepE3Cycle() {
        /* Executes E3 Cycle */
        const op = this.opCode;

        switch (op) {

        default:
            this.panic(`E-3 op not implemented ${op}`);
            break;
        }
    }


    /*******************************************************************
    *  Processor Control                                               *
    *******************************************************************/

    /**************************************/
    enterLimbo(entryContext=null, entryFcn=null) {
        /* Stops processing by setting this.procState to Processor.procStateLimbo. This
        will cause this.run() to exit but leave the Processor in AUTOMATIC and
        not MANUAL mode. Typically used for read/write interlock conditions and
        input I/O. To get out of Limbo, you'll need to call run(), or do RELEASE
        and RESET then manually restart the system.
        "entryFcn" is a function to call upon entering Limbo state. "entryContext"
        is the object context ("this" value) to apply to that call */

        this.limboEntryFcn = entryFcn;
        this.limboEntryContext = entryContext;
        this.setProcState(Processor.procStateLimbo);
    }

    /**************************************/
    checkStop(msg) {
        /* Turns on the CHECK STOP lamp, enters MANUALmode, and logs "msg" */

        this.gateCHECK_STOP.value = 1;
        this.exitAutomatic();
        this.enterManual();
        console.info(`>>CHECK STOP: ${msg}`);
        console.trace();
    }

    /**************************************/
    verifyCheckStop() {
        /* Examines all of the conditions that can cause a check stop and turns
        off the lamp if none exist any longer */

        const disk = this.diskAddrCheck.value || this.diskCylOflowCheck.value || this.diskWLRRBCCheck.value;
        const parity = this.parityMBREvenCheck.value || this.parityMBROddCheck.value;
        const io = this.ioPrinterCheck.value || this.ioReadCheck.value || this.ioWriteCheck.value;
        const oflow = this.oflowArithCheck.value || this.oflowExpCheck.value;

        if (!this.parityMARCheck.value &&
                !(disk && this.diskStopSwitch) && !(parity && this.parityStopSwitch) &&
                !(io && this.ioStopSwitch) && !(oflow && this.oflowStopSwitch)) {
            this.gateCHECK_STOP.value = 0;
        }
    }

    /**************************************/
    panic(msg) {
        /* Forces a CHECK STOP and immediate MANUAL mode. Used internally */

        this.gateTHERMAL.value = 1;
        this.checkStop(msg);
        this.context.controlPanel.alert("<PANIC STOP> " + msg);         // Debug only //
    }

    /**************************************/
    async run() {
        /* Main execution control loop for the processor. Does one iteration per
        T-clock cycle. Attempts to throttle performance to approximate that of a
        real 1130. Executes clock cycles until some sort of stop condition is
        detected */

        if (this.running) {
            this.panic("Multiple instances of this.run() active");
            return;
        }

        this.running = true;
        this.ffRUN.value = 1;
        this.envir.startTiming();

        do {
            this.regT.value = this.tStateFFs[this.tState];
            // this.traceState();          // >>>>> DEBUG ONLY <<<<<

            switch (this.procState) {
            case Processor.procStateI1:
                this.stepI1Cycle()
                break;

            case Processor.procStateI2:
                this.stepI2Cycle();
                break;

            case Processor.procStateIX:
                this.stepIXCycle();
                break;

            case Processor.procStateIA:
                this.stepIACycle();
                break;

            case Processor.procStateE1:
                this.stepE1Cycle();
                break;

            case Processor.procStateE2:
                this.stepE2Cycle();
                break;

            case Processor.procStateE3:
                this.stepE3Cycle();
                break;

            case Processor.procStateLimbo:
                await this.envir.throttle();
                this.running = false;
                if (this.limboEntryFcn) {
                    this.limboEntryFcn.call(this.limboEntryContext, this.limboEntryFcn);
                }
                return;             // exit into Limbo state
                break;

            default:
                this.panic(`>>INVALID PROC STATE: ${this.procState}`);
                break;
            }

            // Increment the T-clock and check for stop conditions.
            if (this.tState < 7) {
                ++this.tState;
            } else if (this.modeSwitch == Processor.modeSMC) {
                this.stopLatch = true;          // SMC => stop at end of memory cycle (T7)
            }

            if (this.modeSwitch == Processor.modeSS) {
                this.stopLatch = true;          // SS => stop on each T-clock cycle
            }

            if (this.stopLatch) {
                this.running = false;
            }

            // Increment the emulation clock, and if the time slice has ended,
            // throttle performance. We need to increment after the register and
            // flip-flop states have been set so that register their glow values
            // will be computed properly.
            if (this.envir.tick()) {
                if (!(this.gateRD.value || this.gateWR.value)) { // not doing I/O
                    const delayStart = performance.now();
                    const delay = this.envir.eTime - delayStart;
                    this.avgThrottleDelay =
                            this.avgThrottleDelay*Processor.delayAlpha1 + delay*Processor.delayAlpha;

                    await this.envir.throttle();

                    this.avgThrottleDelta = this.avgThrottleDelta*Processor.delayAlpha1 +
                            (performance.now() - delayStart - delay)*Processor.delayAlpha;
                }
            }
        } while (this.running);

        this.ffRUN.value = 0;
        this.envir.restartTiming();
    }


    /*******************************************************************
    *  Operator Interface                                              *
    *******************************************************************/

    /**************************************/
    manualReset() {
        /* Resets the internal processor state after power-on or the MANUAL key.
        It can only be performed in manual mode */

    }

    /**************************************/
    start() {
        /* Initiates the processor on the Javascript thread */

        if (this.gatePOWER_ON.value && this.gateMANUAL.value && !this.gateCHECK_STOP.value) {
            this.gateSCE.value = 0;     // reset single-cycle mode
            this.gateSAVE.value = 0;
            this.exitManual();
            this.gateRUN.value = 1;
            if (this.gateCLR_MEM.value) {
                this.clearMemory();     // async -- returns immediately
            } else {
                this.enterAutomatic();  // necessary when resuming an I/O (e.g., after PT punch error)
                this.run();             // async
            }
        }
    }

    /**************************************/
    stopSI() {
        /* If the processor is running, stops it at the end of the current
        instruction. If the processor is already in manual mode, executes the
        next instruction, then stops the processor */

        if (this.gatePOWER_ON.value && !this.gateCHECK_STOP.value) {
            this.gateSTOP.value = 1;    // stop processor at end of current instruction
            if (this.gateMANUAL.value) {
                this.exitManual();
                this.run();             // async - singe-step one instruction
            }
        }
    }

    /**************************************/
    stopSS() {
        /* If the processor is running, stops it at the end of the current
        memory cycle, but leaves it in AUTOMATIC mode, even though MANUAL is also
        set. Otherwise, executes the next memory cycle, then stops the processor */

        if (this.gatePOWER_ON.value && !this.gateCHECK_STOP.value &&
                // Not sure about this next part, but it's mentioned in Germain p.25:
                // Don't allow SCE during I/O unless it's Typewriter or Paper Tape output.
                !(this.gateRD.value || (this.gateWR.value &&
                        !(this.ioSelectNr==1 || this.ioSelectNr==2 || this.ioSelectNr==32)))) {
            this.gateSCE.value = 1;     // single memory-cycle latch
            this.gateRUN.value = 1;
            if (this.gateMANUAL.value) {
                // Singe-step one memory cycle (ignoring that we're in MANUAL mode).
                this.run();             // async
            } else {
                // Stop processor after next memory cycle.
                this.enterManual();
            }
        }
    }

    /**************************************/
    startEmulationSlowdown(timestamp) {
        /* Handles start of emulation slowdown due to browser throttling */

        // Presently this is just a stub to satisfy the API.
        //for(let name in this.context.devices) {
        //    this.context.devices[name].startEmulationSlowdown(timestamp);
        //}
    }

    /**************************************/
    endEmulationSlowdown(deltaTime) {
        /* Handles end of emulation slowdown due to browser throttling */

        this.envir.startTiming();
        //for (let name in this.context.devices) {
        //    this.context.devices[name].endEmulationSlowdown(deltaTime);
        //}
    }


    /*******************************************************************
    *  Initialization & Termination                                    *
    *******************************************************************/

    /**************************************/
    powerUp() {
        /* Powers up and initializes the processor */

        if (!this.gatePOWER_ON.value) {
            this.gatePOWER_ON.value = 1;
            this.enterManual();                         // must be set for manualReset()
            this.gateIA_SEL.value = 1;                  // enable indirect addressing
            this.devices = this.context.devices;        // I/O device objects
            this.loadMemory();                          // >>> DEBUG ONLY <<<
            this.manualReset();
            this.envir.startTiming();
        }
    }

    /**************************************/
    powerDown() {
        /* Powers down the processor */

        if (this.gateRD.value || this.gateWR.value || !this.gateMANUAL.value) {
            this.release();
            this.enterManual();                         // stop immediately
            setTimeout(() => {this.powerDown}, 100);
            return;
        }

        this.gatePOWER_ON.value = false;
        this.gatePOWER_READY.value = false;
        for (let prop in this) {
            if (this[prop] instanceof FlipFlop || this[prop] instanceof Register) {
                this[prop].intVal = 0;
            }
        }
    }

    /**************************************/
    loadMemory() {
        /* Loads the multiply table and any optional debugging code into the
        initial memory image. The routine should be enabled in this.powerUp()
        only temporarily for demo and debugging purposes */

        const loadMemory = (addr, digits) => {
            const numRex = /[0-9]/;
            const flagRex = /[@-I]/;
            const zero = ("0").charCodeAt(0);
            const flagZero = ("]").charCodeAt(0);
            const undigitMap = {"|": 0xA, "$": 0xB, "@": 0xC, "%": 0xD, "&": 0xE, "}": 0xF};

            let d = 0;
            let flagged = false;
            let odd = addr & 1;

            this.regMAR.binaryValue = addr;
            this.regMIR.correctedValue = this.MM[addr >>> 1];

            for (let c of digits.toUpperCase()) {
                if (c == "~") {
                    flagged = true;
                } else if (c != " ") {
                    if (numRex.test(c)) {
                        d = c.charCodeAt(0) - zero;
                    } else if (flagRex.test(c)) {
                        d = (c.charCodeAt(0) - flagZero) | Register.flagMask;
                    } else if (c in undigitMap) {
                        d = undigitMap[c];
                    } else {
                        d = 0xF;    // Group Mark
                    }

                    if (flagged) {
                        flagged = false;
                        d |= Register.flagMask;
                    }

                    if (odd) {
                        this.regMIR.odd = Envir.oddParity5[d];
                        this.store();
                        this.regMAR.incr(2);
                    } else {
                        this.regMIR.even = Envir.oddParity5[d];
                    }

                    odd = 1-odd;
                }
            }

            if (odd) {
                this.regMIR.odd = Envir.oddParity5[0];
                this.store();
            }
        };

        // First, clear memory to zeroes.
        this.regMIR.clear();
        this.MM.fill(this.regMIR.value);

        // Multiplication table
        loadMemory(100,
            "00000000000010203040002040608000306090210040802161" +      // 100-149
            "00500151020060218142007041128200806142230090817263" +      // 150-199
            "00000000005060708090012141618151811242720242822363" +      // 200-249
            "52035304540363248445532494653604846546275445362718");      // 250-299

        this.regMAR.clear();
        this.regMIR.clear();
    }

} // class Processor
