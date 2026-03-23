BRAILLE_MAP = {
    'a':'100000','b':'110000','c':'100100','d':'100110','e':'100010',
    'f':'110100','g':'110110','h':'110010','i':'010100','j':'010110',
    'k':'101000','l':'111000','m':'101100','n':'101110','o':'101010',
    'p':'111100','q':'111110','r':'111010','s':'011100','t':'011110',
    'u':'101001','v':'111001','w':'010111','x':'101101','y':'101111',
    'z':'101011',
    '1':'010000','2':'011000','3':'010010','4':'010011','5':'010001',
    '6':'011010','7':'011011','8':'011001','9':'001010','0':'001011',
    '.':'010011',',':'010000','?':'100011','!':'011010',
    ':':'010010',';':'011000',"'":'001000','"':'001100',
    '-':'001001','(':'100101',')':'011101','/':'001101',
    '@':'010110','%':'100100','&':'111111',
    '+':'011101','=':'111110','<':'110011','>':'001110',
    ' ':'000000',
}

NUMBER_INDICATOR = '001111'
CAPITAL_INDICATOR = '000001'

def encode_text(text):
    tokens = []
    in_number = False
    for ch in text:
        if ch.isupper():
            in_number = False
            tokens.append({
                'char': ch,
                'pattern': CAPITAL_INDICATOR,
                'label': 'CAP',
                'type': 'cap_indicator'
            })
            tokens.append({
                'char': ch,
                'pattern': BRAILLE_MAP.get(ch.lower(), '000000'),
                'label': ch,
                'type': 'capital'
            })

        elif ch.isdigit():
            if not in_number:
                tokens.append({
                    'char': '#',
                    'pattern': NUMBER_INDICATOR,
                    'label': '#',
                    'type': 'num_indicator'
                })
                in_number = True
            tokens.append({
                'char': ch,
                'pattern': BRAILLE_MAP.get(ch, '000000'),
                'label': ch,
                'type': 'number'
            })

        elif ch == ' ':
            in_number = False
            tokens.append({
                'char': ' ',
                'pattern': '000000',
                'label': '',
                'type': 'space'
            })

        elif ch.islower():
            in_number = False
            tokens.append({
                'char': ch,
                'pattern': BRAILLE_MAP.get(ch, '000000'),
                'label': ch,
                'type': 'letter'
            })

        else:
            in_number = False
            pattern = BRAILLE_MAP.get(ch, '000000')
            tokens.append({
                'char': ch,
                'pattern': pattern,
                'label': ch,
                'type': 'punct'
            })

    return tokens


def chunk_for_display(tokens, max_cells=60):
    return tokens[:max_cells]


def tokens_to_patterns(tokens):
    return [t['pattern'] for t in tokens]


def simple_summary(text, sentence_count=3):
    import re
    sentences = re.split(r'(?<=[.!?])\s+', text.strip())
    return '. '.join(sentences[:sentence_count]) + '.'