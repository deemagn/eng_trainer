const IN = [
    'summer', 'autumn', 'spring', 'winter',
    'the morning', 'the evening', 'the afternoon',
    '1875', '2027', '2007', '2022', '1939', '1991', '785 B.C.',
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const AT = [
    'noon', 'midnight', 'night', '3:30 PM', '19:30', '12:00',
    '7 o\u2019clock', '16:45', '9 AM', '6:30 AM', '9 PM',
];
const ON = [
    'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
    'my birthday', 'Christmas', 'Labor Day', 'Easter',
    'Dec. 19th', 'Jan. 31st', 'the 16th of May', 'the 4th of June', 'Apr. 18th',
];

export const timePrepositions = [
    ...IN.map(text => ({ text, answer: 'in' })),
    ...AT.map(text => ({ text, answer: 'at' })),
    ...ON.map(text => ({ text, answer: 'on' })),
];
