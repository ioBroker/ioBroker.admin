import React, { type JSX } from 'react';
import { Accordion, AccordionDetails, AccordionSummary } from '@mui/material';

import { ExpandMore as ExpandMoreIcon } from '@mui/icons-material';

import MaterialDynamicIcon from '../../helpers/MaterialDynamicIcon';

const styles: Record<string, React.CSSProperties> = {
    row: {
        paddingLeft: 8,
        flexDirection: 'row-reverse',
        minHeight: '48px !important',
        height: 48,
        fontWeight: 'bold',
        fontSize: 16,
    },
    iconStyle: {
        marginRight: 10,
    },
    wrapperName: {
        margin: '0 10px',
        display: 'flex',
        alignItems: 'center',
    },
    info: {
        marginLeft: 'auto',
        paddingRight: 8,
        fontWeight: 'normal',
        fontSize: 14,
        opacity: 0.7,
        whiteSpace: 'nowrap',
    },
    wrapperChildren: {
        width: '100%',
    },
    accordionDetails: {
        padding: 0,
    },
    accordion: {
        margin: '1px 0 !important',
    },
};

interface InstanceCategoryProps {
    name: string;
    key: string;
    children: JSX.Element[] | JSX.Element;
    expanded: boolean;
    onExpand: (expanded: boolean) => void;
    /** Shown instead of the name, e.g. for a compact group */
    title?: string | JSX.Element;
    /** Shown instead of the icon of the category */
    icon?: JSX.Element;
    /** Shown on the right, e.g. the number of instances */
    info?: string;
    /** The color of the group: a bar on the left and the icon */
    color?: string;
    /** Buttons after the title, e.g. to edit the group: a click on them does not open or close the group */
    actions?: JSX.Element | null;
}

function InstanceCategory({
    name,
    key,
    children,
    expanded,
    onExpand,
    title,
    icon,
    info,
    color,
    actions,
}: InstanceCategoryProps): JSX.Element {
    return (
        <Accordion
            expanded={!!expanded}
            onChange={() => onExpand(!expanded)}
            style={styles.accordion}
            key={key}
            square
        >
            <AccordionSummary
                style={color ? { ...styles.row, borderLeft: `6px solid ${color}`, paddingLeft: 2 } : styles.row}
                expandIcon={<ExpandMoreIcon />}
                slotProps={{ content: { style: { alignItems: 'center' } } }}
            >
                <div style={styles.wrapperName}>
                    {icon ? (
                        <span style={{ ...styles.iconStyle, display: 'flex', color }}>{icon}</span>
                    ) : (
                        <MaterialDynamicIcon
                            iconName={name}
                            style={styles.iconStyle}
                        />
                    )}
                    {title || name}
                    {actions ? (
                        <span
                            style={{ display: 'flex', marginLeft: 8 }}
                            onClick={e => e.stopPropagation()}
                            onFocus={e => e.stopPropagation()}
                        >
                            {actions}
                        </span>
                    ) : null}
                </div>
                {info ? <div style={styles.info}>{info}</div> : null}
            </AccordionSummary>
            <AccordionDetails style={styles.accordionDetails}>
                <div style={styles.wrapperChildren}>{children}</div>
            </AccordionDetails>
        </Accordion>
    );
}

export default InstanceCategory;
