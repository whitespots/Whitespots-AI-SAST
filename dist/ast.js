import Parser from "tree-sitter";
import JavaScript from "tree-sitter-javascript";
import Python from "tree-sitter-python";
import Go from "tree-sitter-go";
import Java from "tree-sitter-java";
import Php from "tree-sitter-php";
import Ruby from "tree-sitter-ruby";
import Rust from "tree-sitter-rust";
import C from "tree-sitter-c";
import Cpp from "tree-sitter-cpp";
import CSharp from "tree-sitter-c-sharp";
import Ts from "tree-sitter-typescript";
export function parseSymbolsWithTreeSitter(file) {
    const language = languageFor(file.language);
    if (!language) {
        return [];
    }
    try {
        const parser = new Parser();
        parser.setLanguage(language);
        const tree = parser.parse(file.content);
        const symbols = [];
        visit(tree.rootNode, symbols);
        return symbols;
    }
    catch {
        return [];
    }
}
function languageFor(language) {
    switch (language) {
        case "JavaScript":
            return JavaScript;
        case "TypeScript":
            return Ts.typescript ?? Ts;
        case "Python":
            return Python;
        case "Go":
            return Go;
        case "Java":
            return Java;
        case "PHP":
            return Php;
        case "Ruby":
            return Ruby;
        case "Rust":
            return Rust;
        case "C":
            return C;
        case "C++":
        case "C/C++":
            return Cpp;
        case "C#":
            return CSharp;
        default:
            return undefined;
    }
}
function visit(node, symbols) {
    if (isSymbolNode(node.type)) {
        const name = findName(node);
        if (name) {
            symbols.push({
                name,
                startLine: node.startPosition.row + 1,
                endLine: node.endPosition.row + 1
            });
        }
    }
    for (let index = 0; index < node.childCount; index += 1) {
        const child = node.child(index);
        if (child) {
            visit(child, symbols);
        }
    }
}
function isSymbolNode(type) {
    return [
        "function_declaration",
        "method_definition",
        "function_definition",
        "class_declaration",
        "class_definition",
        "method_declaration",
        "constructor_declaration",
        "interface_declaration",
        "struct_item",
        "impl_item",
        "function_item"
    ].includes(type);
}
function findName(node) {
    const byField = node.childForFieldName("name");
    if (byField?.text) {
        return byField.text;
    }
    for (let index = 0; index < node.childCount; index += 1) {
        const child = node.child(index);
        if (child && ["identifier", "property_identifier", "type_identifier"].includes(child.type)) {
            return child.text;
        }
    }
    return undefined;
}
//# sourceMappingURL=ast.js.map