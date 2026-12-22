/***********************************************************************
* retro-1130/webUI ConsoleModeSwitch.js
************************************************************************
* Copyright (c) 2026, Paul Kimpel.
* Licensed under the MIT License, see
*       http://www.opensource.org/licenses/mit-license.php
************************************************************************
* JavaScript class module for the Console Mode Switch.
************************************************************************
* 2026-12-05  P.Kimpel
*   Original version, from retro-1620 MARSelectorKnob.
***********************************************************************/

export {ConsoleModeSwitch};

class ConsoleModeSwitch {

    static canvasClassName = "modeSwitchKnob";
    static canvasColor = "transparent";
    static captionClassName = "modeSwitchCaption";
    static degrees = Math.PI/180;
    static diskClassName = "modeSwitchDisk";
    static diskWidth = 7;                                       // arbitrary units
    static knobWidth = 2.75;                                    // arbitrary units
    static tipLength = ConsoleModeSwitch.knobWidth/2 + 0.625;   // arbitrary units
    static baseAngle = 60*ConsoleModeSwitch.degrees/2;
    static tipAngle = 8*ConsoleModeSwitch.degrees/2;
    static stepPeriod = 150;                                    // knob step period, ms


    constructor(parent, id, initial, positions, captions) {
        /* Constructor for the 1130 Control Panel MARS Register Selector knob.
            parent      the containing DOM element; the control will be sized to fill
                        this element
            id          the DOM id for the knob element (i.e., its canvas)
            initial     the 0-relative index indicating the default position of the switch;
            positions   an array of angles for the knob positions (in degrees, where 0 is
                            straight up)
            captions    an arrays of caption labels corresponding to each position
        */
        const cms = ConsoleModeSwitch;  // convenience abbreviation

        this.parent = parent;           // the parent div
        this.position = 0;              // current knob position
        this.positions = [];            // knob position angles
        this.direction = 1;             // current stepping direction
        this.changeListener = null;     // listener function to report switch changes -- only one allowed

        this.boundStep = this.step.bind(this);
        this.boundCaptionClick = this.captionClick.bind(this);

        // visible DOM element
        this.element = document.createElement("div");   /* the "disk" */
        this.element.id = id;
        this.element.className = cms.diskClassName;
        parent.appendChild(this.element);
        this.diskSize = this.element.clientWidth;
        this.canvasDiameter = cms.tipLength*2/cms.diskWidth*this.diskSize;
        this.knobRadius = cms.knobWidth/2/cms.diskWidth*this.diskSize;

        this.canvas = document.createElement("canvas"); /* the "knob" */
        this.canvas.width = this.canvas.height = this.canvasDiameter;
        this.canvas.className = cms.canvasClassName;
        this.element.appendChild(this.canvas);

        // Build the captions
        let offset = Math.round(this.diskSize/2);
        let radius = Math.round((this.diskSize)/2) - 28;
        for (let i=0; i<positions.length; ++i) {
            let angle = Math.PI - positions[i]*cms.degrees;
            this.positions.push(angle);
            let caption = document.createElement("div");
            caption.id = `${id}_${i}`;
            caption.className = cms.captionClassName;
            let x = Math.sin(angle)*radius + offset;
            let y = Math.cos(angle)*radius + offset;
            caption.style.left = `${x}px`;
            caption.style.top = `${y}px`;
            caption.innerHTML = captions[i];
            this.element.appendChild(caption);
            caption.addEventListener("click", this.boundCaptionClick, false);
        }

        this.set(initial);              // set to its initial position
        this.canvas.addEventListener("click", this.boundStep, false);
    }

    /**************************************/
    setChangeListener(listener) {
        /* Sets an event handler whenever the knob position is changed. Note
        that this is not a JavaScript event mechanism. It only sets a call-back
        function, and only one function at a time is supported. When the knob
        position is changed and has reached its destination, the listener will
        be called with the new 0-relative position as its only parameter */

        this.changeListener = listener;
    }

    /**************************************/
    removeChangeListener() {
        /* Removes any event handler for knob position changes */

        this.changeListener = null;
    }

    /**************************************/
    set(position) {
        /* Changes the visible state of the knob according to the position index
        and sets this.position to the new position */
        const dc = this.canvas.getContext("2d");
        const posTop = this.positions.length - 1;
        const fullCircle = 360*ConsoleModeSwitch.degrees;
        let radius = Math.round(this.canvasDiameter/2);

        if (position < 0) {
            this.position = 0;
            this.direction = 1;
        } else if (position > posTop) {
            this.position = posTop;
            this.direction = -1;
        } else {
            this.position = position;
        }

        dc.save();
        dc.translate(radius, radius);                   // move origin to the center
        dc.fillStyle = ConsoleModeSwitch.canvasColor;   // fill in the panel background (aids antialiasing)
        dc.clearRect(-radius, -radius, this.canvasDiameter, this.canvasDiameter);

        // Compute the pointer wedge verticies.
        //radius -= 2;
        let angle = this.positions[this.position];

        let angle1 = angle + Math.PI + ConsoleModeSwitch.baseAngle;
        let b1x = Math.sin(angle1)*radius/2;
        let b1y = Math.cos(angle1)*radius/2;
        let angle2 = angle + Math.PI - ConsoleModeSwitch.baseAngle;
        let b2x = Math.sin(angle2)*radius/2;
        let b2y = Math.cos(angle2)*radius/2;

        let angle3 = angle - ConsoleModeSwitch.tipAngle;
        let t1x = Math.sin(angle3)*radius;
        let t1y = Math.cos(angle3)*radius;
        let angle4 = angle + ConsoleModeSwitch.tipAngle;
        let t2x = Math.sin(angle4)*radius;
        let t2y = Math.cos(angle4)*radius;

        // Draw the pointer wedge.
        dc.beginPath();
        dc.moveTo(t1x, t1y);
        dc.fillStyle = "#EEE";
        dc.shadowOffsetX = 1;
        dc.shadowOffsetY = 1;
        dc.shadowColor = "#000";
        dc.shadowBlur = 2;
        dc.lineTo(t2x, t2y);
        dc.lineTo(b2x, b2y);
        dc.lineTo(b1x, b1y);
        dc.fill();
        dc.closePath();

        // Draw the pointer knob
        dc.beginPath();
        dc.moveTo(0, 0);
        dc.strokeStyle = "silver";
        dc.lineWidth = this.knobRadius/4;
        dc.fillStyle = "#222";
        dc.shadowOffsetX = 8;
        dc.shadowOffsetY = 8;
        dc.shadowColor = "#000";
        dc.shadowBlur = 16;
        dc.arc(0, 0, this.knobRadius, 0, fullCircle, false);
        dc.stroke();
        dc.shadowColor = "transparent"; // don't draw shadow on the fill
        dc.fill();
        dc.closePath();

        dc.restore();                   // pop the outermost save()
    }

    /**************************************/
    step(ev) {
        /* Event handler for clicks within the "disk" (this.canvas). Steps the
        tip of the knob to its next position in the direction of the click. If
        it is at a limit position, reverses direction */
        let newPos = this.position + this.direction;

        if (newPos < 0) {
            newPos = 1;
            this.direction = 1;
        } else if (newPos >= this.positions.length) {
            newPos = this.positions.length-2;
            this.direction = -1;
        }

        this.moveTo(newPos);
        if (this.changeListener) {
            this.changeListener(this.position);
        }
    }

    /**************************************/
    moveTo(position) {
        /* Steps the knob to the specified position, updating the stepping
        direction as necessary */
        let newPos = Math.min(Math.max(position, 0), this.positions.length-1);
        let steps = newPos - this.position;

        const nextStep = () => {
            this.set(this.position+this.direction);
            if (this.position != newPos) {
                setTimeout(nextStep, ConsoleModeSwitch.stepPeriod);
             } else {
               if (this.changeListener) {
                    this.changeListener(this.position);
                }
            }
        };

        this.direction = Math.sign(steps);
        if (steps) {
            nextStep();
        }
    }

    /**************************************/
    captionClick(ev) {
        /* Handles a click event on one of the position captions to move the
        knob to the position of that caption */
        let e = ev.target;

        while (e.tagName != "DIV") {
            e = e.parentElement;
        }

        let id = e.id;
        let [prefix, suffix] = id.split("_");

        if (prefix == this.element.id) {
            let position = parseInt(suffix, 10) ?? -1;
            if (position < this.positions.length && position >= 0) {
                ev.stopPropagation();
                this.moveTo(position);
            }
        }
    }

} // class ConsoleModeSwitch
